import highlightCss from "./highlight.css?inline";
import hudCss from "./hud.css?inline";
import { arabicToJapanese } from "./numeral-converter.ts";

const JUMP_HIGHLIGHT_NAME = "egov-jump";
const ARTICLE_HEADING_SELECTOR =
  '[class*="ArticleTitle"], [class*="ParagraphNum"], [class*="paragraphtitle"]';
const EXCLUDED_SEARCH_SELECTOR = "a, script, style, noscript";
const ARTICLE_CONTINUATION_REGEX = /[\d０-９の]/;

interface JumpHUD {
  host: HTMLDivElement;
  container: HTMLDivElement;
  text: HTMLSpanElement;
}

interface MatchCandidate {
  node: HTMLElement;
  score: number;
  text: string;
}

let inputBuffer = "";
let inputTimeout: number | undefined;
let jumpTimeout: number | undefined;
let highlightTimeout: number | undefined;
let hud: JumpHUD | null = null;

function createStyleSheet(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

// Adopted style sheets belong to the document, so they survive the site's DOM
// re-rendering.
document.adoptedStyleSheets.push(createStyleSheet(highlightCss));

const hudSheet = createStyleSheet(hudCss);

/**
 * Returns the HUD that shows the typed article number, creating it if needed.
 */
function getOrCreateHUD(): JumpHUD {
  // Reset the HUD if the site's DOM re-rendering detached it.
  if (hud && !hud.host.isConnected) {
    hud = null;
  }
  if (hud) return hud;

  const host = document.createElement("div");
  const shadowRoot = host.attachShadow({ mode: "closed" });
  shadowRoot.adoptedStyleSheets = [hudSheet];

  const container = document.createElement("div");
  container.className = "hud";
  container.popover = "manual";

  const label = document.createElement("span");
  label.className = "label";
  label.textContent = "Jump to";

  const textContainer = document.createElement("div");
  textContainer.className = "text-container";

  const text = document.createElement("span");
  text.className = "text";

  const cursor = document.createElement("span");
  cursor.className = "cursor";

  textContainer.append(text, cursor);
  container.append(label, textContainer);
  shadowRoot.append(container);
  document.body.append(host);

  hud = { host, container, text };
  return hud;
}

type ArticleParts = [string, ...string[]];

function parseArticleParts(input: string): ArticleParts | null {
  const [main, ...sub] = input.trim().split(/\s+/);
  return main ? [main, ...sub] : null;
}

function formatArticle(
  [main, ...sub]: ArticleParts,
  mapPart: (part: string) => string = (part) => part,
): string {
  return `第${mapPart(main)}条${sub.map((part) => `の${mapPart(part)}`).join("")}`;
}

/**
 * Updates the text that the HUD shows.
 */
function updateHUD(text: string) {
  try {
    if (text.length === 0 && !hud?.host.isConnected) return;
    const currentHud = getOrCreateHUD();
    const parts = parseArticleParts(text);

    if (parts) {
      currentHud.text.textContent = formatArticle(parts);
      currentHud.container.showPopover();
    } else {
      currentHud.container.hidePopover();
    }
  } catch (err) {
    console.warn("[jump] updateHUD error:", err);
    hud = null;
  }
}

function resetInputBuffer() {
  window.clearTimeout(inputTimeout);
  inputTimeout = window.setTimeout(() => {
    inputBuffer = "";
    updateHUD("");
  }, 1000);
}

function toFullWidth(s: string): string {
  return s.replace(/\d/g, (m) => String.fromCharCode(m.charCodeAt(0) + 0xfee0));
}

function normalizeArticleText(text: string): string {
  return text.replace(/[\s,]/g, "");
}

function findArticleMatchIndex(
  normalizedText: string,
  targetText: string,
): number {
  let fromIndex = 0;
  while (fromIndex <= normalizedText.length - targetText.length) {
    const index = normalizedText.indexOf(targetText, fromIndex);
    if (index === -1) return -1;
    const nextChar = normalizedText[index + targetText.length];
    if (!nextChar || !ARTICLE_CONTINUATION_REGEX.test(nextChar)) {
      return index;
    }
    fromIndex = index + 1;
  }
  return -1;
}

function scrollToArticle(input: string) {
  const parts = parseArticleParts(input);
  if (!parts) return;

  const targets = [
    formatArticle(parts),
    formatArticle(parts, toFullWidth),
    formatArticle(parts, (part) => arabicToJapanese(Number(part))),
  ];

  const candidates: MatchCandidate[] = [];

  // 1. Try to find by class ArticleTitle, ParagraphNum, or paragraphtitle (reliable)
  for (const node of document.querySelectorAll(ARTICLE_HEADING_SELECTOR)) {
    if (
      !(node instanceof HTMLElement) ||
      node.closest(EXCLUDED_SEARCH_SELECTOR)
    ) {
      continue;
    }

    const normalizedText = normalizeArticleText(node.textContent ?? "");
    for (const targetText of targets) {
      const index = findArticleMatchIndex(normalizedText, targetText);
      if (index === -1) continue;

      let score = 0;
      const classAttr = node.className;
      if (
        classAttr.includes("ArticleTitle") ||
        classAttr.includes("paragraphtitle")
      ) {
        score += 1000;
      }
      if (classAttr.includes("ParagraphNum")) score += 500;
      if (index === 0) score += 2000;

      candidates.push({ node, score, text: targetText });
      break;
    }
  }

  // 2. Fallback to a single general text-node walk
  if (candidates.length === 0) {
    const seenNodes = new Set<HTMLElement>();
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT,
    );

    for (
      let textNode = walker.nextNode();
      textNode;
      textNode = walker.nextNode()
    ) {
      const text = textNode.nodeValue;
      if (!text?.includes("第")) continue;

      let node = textNode.parentElement;
      if (!node || node.closest(EXCLUDED_SEARCH_SELECTOR)) continue;

      let matchedTarget: string | undefined;
      let index = -1;
      while (node && node !== document.body) {
        const normalizedText = normalizeArticleText(node.textContent ?? "");
        for (const targetText of targets) {
          index = findArticleMatchIndex(normalizedText, targetText);
          if (index !== -1) {
            matchedTarget = targetText;
            break;
          }
        }
        if (matchedTarget) break;

        const lastDai = normalizedText.lastIndexOf("第");
        const tail = lastDai === -1 ? "" : normalizedText.slice(lastDai);
        if (!tail || !targets.some((target) => target.startsWith(tail))) break;

        node = node.parentElement;
      }

      if (!node || node === document.body || !matchedTarget) continue;
      if (seenNodes.has(node)) continue;
      seenNodes.add(node);

      candidates.push({
        node,
        score: index === 0 ? 100 : 0,
        text: matchedTarget,
      });
    }
  }

  if (candidates.length > 0) {
    // Separate TOC candidates and main content candidates
    // TOC entries usually have very short text content and are often in a sidebar
    const { toc: tocCandidates = [], main: mainCandidates = [] } =
      Object.groupBy(candidates, (c) =>
        c.node.closest(
          'aside, nav, [class*="side"], [class*="tree"], [id*="side"], [id*="tree"], [class*="toc"], [id*="toc"]',
        )
          ? "toc"
          : "main",
      );

    // Pick the best for each
    tocCandidates.sort((a, b) => b.score - a.score);
    mainCandidates.sort((a, b) => b.score - a.score);

    const bestToc = tocCandidates[0];
    const bestMain = mainCandidates[0];

    if (bestToc) {
      // Trigger the site's own jump logic by clicking the TOC entry
      bestToc.node.click();
      // Also scroll the TOC itself to show the selection
      bestToc.node.scrollIntoView({ block: "center" });
    }

    if (bestMain) {
      // Scroll to and highlight the article in the main content area
      bestMain.node.scrollIntoView({ block: "center" });
      highlightText(bestMain.node, bestMain.text);
    } else if (bestToc) {
      // If only TOC found, highlight it there as fallback
      highlightText(bestToc.node, bestToc.text);
    }
  }
}

/**
 * Highlights only the given text within the node.
 */
function highlightText(node: HTMLElement, searchText: string) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  for (let current = walker.nextNode(); current; current = walker.nextNode()) {
    if (current instanceof Text) {
      textNodes.push(current);
    }
  }
  const first = textNodes[0];
  const last = textNodes.at(-1);
  if (!first || !last) return;

  const fullText = textNodes.map((tn) => tn.data).join("");
  const escapedText = Array.from(searchText, (c) => RegExp.escape(c)).join(
    "\\s*",
  );
  const match = new RegExp(escapedText).exec(fullText);

  const range = new Range();
  if (match && match[0].length > 0) {
    const matchStart = match.index;
    const matchEnd = matchStart + match[0].length;
    let offset = 0;
    let startSet = false;
    let endSet = false;

    for (const tn of textNodes) {
      const nextOffset = offset + tn.data.length;
      if (!startSet && nextOffset > matchStart) {
        range.setStart(tn, matchStart - offset);
        startSet = true;
      }
      if (startSet && nextOffset >= matchEnd) {
        range.setEnd(tn, matchEnd - offset);
        endSet = true;
        break;
      }
      offset = nextOffset;
    }
    if (!startSet || !endSet) return;
  } else {
    range.setStart(first, 0);
    range.setEnd(last, last.data.length);
  }

  window.clearTimeout(highlightTimeout);
  CSS.highlights.set(JUMP_HIGHLIGHT_NAME, new Highlight(range));

  highlightTimeout = window.setTimeout(() => {
    CSS.highlights.delete(JUMP_HIGHLIGHT_NAME);
    highlightTimeout = undefined;
  }, 2000);
}

function triggerAutoJump() {
  window.clearTimeout(jumpTimeout);

  if (inputBuffer.endsWith(" ")) {
    return;
  }

  jumpTimeout = window.setTimeout(() => {
    if (inputBuffer.length > 0) {
      scrollToArticle(inputBuffer);
    }
  }, 500);
}

document.addEventListener("keydown", (e) => {
  try {
    if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;

    if (
      e.target instanceof HTMLElement &&
      (e.target.matches("input, textarea, select") ||
        e.target.isContentEditable)
    ) {
      return;
    }

    if (/^[\d ]$/.test(e.key)) {
      if (e.key === " " && inputBuffer.length === 0) {
        return;
      }

      if (e.key === " ") {
        e.preventDefault();
      }

      inputBuffer += e.key;
      updateHUD(inputBuffer);
      resetInputBuffer();
      triggerAutoJump();
    } else if (e.key === "Backspace") {
      if (inputBuffer.length > 0) {
        inputBuffer = inputBuffer.slice(0, -1);
        updateHUD(inputBuffer);
        resetInputBuffer();
        triggerAutoJump();
      }
    } else if (e.key === "Escape") {
      inputBuffer = "";
      updateHUD("");
      window.clearTimeout(jumpTimeout);
    }
  } catch (err) {
    console.warn("[jump] keydown handler error:", err);
  }
});
