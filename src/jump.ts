import { arabicToJapanese } from "./numeral-converter.ts";

const JUMP_HIGHLIGHT_NAME = "egov-jump";

const HUD_CSS = `
  :host {
    all: initial;
  }
  @keyframes egov-jump-blink {
    0%, 100% { opacity: 1; }
    50% { opacity: 0; }
  }
  .hud {
    position: fixed;
    bottom: 60px;
    left: 50%;
    transform: translateX(-50%) translateY(30px);
    background-color: rgba(255, 255, 255, 0.7);
    backdrop-filter: blur(20px) saturate(180%);
    padding: 16px 32px;
    border-radius: 24px;
    box-shadow: 0 20px 40px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.5);
    color: #1a1a1a;
    font-size: 24px;
    font-weight: 700;
    font-family: "Outfit", "Inter", "Roboto", sans-serif;
    z-index: 10000;
    display: flex;
    align-items: baseline;
    gap: 16px;
    opacity: 0;
    transition: all 0.4s cubic-bezier(0.23, 1, 0.32, 1);
    pointer-events: none;
    letter-spacing: -0.02em;
    scale: 0.9;
  }
  .hud.is-visible {
    opacity: 1;
    transform: translateX(-50%) translateY(0);
    scale: 1;
  }
  .label {
    opacity: 0.4;
    font-size: 12px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.1em;
  }
  .text-container {
    display: flex;
    align-items: baseline;
    gap: 4px;
  }
  .text {
    background: linear-gradient(135deg, #1a1a1a 0%, #4a4a4a 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
  }
  .cursor {
    width: 2px;
    height: 24px;
    background: #007aff;
    display: inline-block;
    animation: egov-jump-blink 1s infinite;
    margin-left: 4px;
  }
`;

interface JumpHUD {
  host: HTMLDivElement;
  container: HTMLDivElement;
  text: HTMLSpanElement;
}

let inputBuffer = "";
let inputTimeout: number | undefined;
let jumpTimeout: number | undefined;
let highlightTimeout: number | undefined;
let highlightSheet: CSSStyleSheet | null = null;
let hudSheet: CSSStyleSheet | null = null;
let hud: JumpHUD | null = null;

function createStyleSheet(css: string): CSSStyleSheet {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(css);
  return sheet;
}

// Adopted style sheets belong to the document, so they survive the site's DOM
// re-rendering and are never added twice.
function adoptStyleSheet(sheet: CSSStyleSheet) {
  if (!document.adoptedStyleSheets.includes(sheet)) {
    document.adoptedStyleSheets.push(sheet);
  }
}

/**
 * HUD（検索窓）を作成・取得する
 */
function getOrCreateHUD(): JumpHUD {
  // SPA の DOM 再レンダリングで HUD が切り離されている場合はリセット
  if (hud && !hud.host.isConnected) {
    hud = null;
  }
  if (hud) return hud;

  if (!document.body) {
    throw new Error("document.body is not available");
  }

  const host = document.createElement("div");
  const shadowRoot = host.attachShadow({ mode: "closed" });
  hudSheet ??= createStyleSheet(HUD_CSS);
  shadowRoot.adoptedStyleSheets = [hudSheet];

  const container = document.createElement("div");
  container.className = "hud";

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
  document.body.appendChild(host);
  void container.offsetWidth;

  hud = { host, container, text };
  return hud;
}

/**
 * HUDの表示を更新する
 */
function updateHUD(text: string) {
  try {
    if (text.length === 0 && !hud?.host.isConnected) return;
    const currentHud = getOrCreateHUD();

    if (text.length > 0) {
      const parts = text.trim().split(/\s+/);
      const main = parts[0] || "";
      const sub = parts.slice(1).join("の");
      currentHud.text.textContent = `第${main}条${sub ? `の${sub}` : ""}`;
      currentHud.container.classList.add("is-visible");
    } else {
      currentHud.container.classList.remove("is-visible");
    }
  } catch (err) {
    console.warn("[jump] updateHUD error:", err);
    hud = null;
  }
}

function resetInputBuffer() {
  if (inputTimeout) window.clearTimeout(inputTimeout);
  inputTimeout = window.setTimeout(() => {
    inputBuffer = "";
    updateHUD("");
  }, 1000);
}

function toFullWidth(s: string): string {
  return s.replace(/[0-9]/g, (m) =>
    String.fromCharCode(m.charCodeAt(0) + 0xfee0),
  );
}

const ARTICLE_HEADING_SELECTOR =
  '[class*="ArticleTitle"], [class*="ParagraphNum"], [class*="paragraphtitle"]';
const EXCLUDED_SEARCH_SELECTOR = "a, script, style, noscript";
const ARTICLE_CONTINUATION_REGEX = /[0-9０-９の]/;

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
  const trimmedInput = input.trim();
  const parts = trimmedInput.split(/\s+/);
  if (parts.length === 0 || parts[0] === "") return;

  const mainArticleStr = parts[0];
  if (!mainArticleStr) return;
  const mainArticleNum = Number(mainArticleStr);
  if (Number.isNaN(mainArticleNum)) return;

  const mainArticleHalf = mainArticleStr;
  const mainArticleFull = toFullWidth(mainArticleHalf);
  const mainArticleJapaneseNumeral = arabicToJapanese(mainArticleNum);

  const subParts = parts.slice(1);
  const subTextHalf = subParts.length > 0 ? `の${subParts.join("の")}` : "";
  const subTextFull =
    subParts.length > 0
      ? `の${subParts.map((s) => toFullWidth(s)).join("の")}`
      : "";
  const subTextJapaneseNumeral =
    subParts.length > 0
      ? `の${subParts.map((s) => arabicToJapanese(Number(s))).join("の")}`
      : "";

  const targets = [
    `第${mainArticleHalf}条${subTextHalf}`,
    `第${mainArticleFull}条${subTextFull}`,
    `第${mainArticleJapaneseNumeral}条${subTextJapaneseNumeral}`,
  ];

  type MatchCandidate = {
    node: HTMLElement;
    score: number;
    text: string;
  };

  const candidates: MatchCandidate[] = [];

  const headingElements = document.querySelectorAll(ARTICLE_HEADING_SELECTOR);

  for (const targetText of targets) {
    // 1. Try to find by class ArticleTitle, ParagraphNum, or paragraphtitle (reliable)
    for (const node of headingElements) {
      if (
        !(node instanceof HTMLElement) ||
        node.closest(EXCLUDED_SEARCH_SELECTOR)
      ) {
        continue;
      }

      const normalizedText = normalizeArticleText(node.textContent ?? "");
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
    }

    if (candidates.length > 0) break;

    // 2. Fallback to general text-node walk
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

      let index = -1;
      while (node && node !== document.body) {
        const normalizedText = normalizeArticleText(node.textContent ?? "");
        index = findArticleMatchIndex(normalizedText, targetText);
        if (index !== -1) break;

        const lastDai = normalizedText.lastIndexOf("第");
        const tail = lastDai === -1 ? "" : normalizedText.slice(lastDai);
        if (!tail || !targetText.startsWith(tail)) break;

        node = node.parentElement;
      }

      if (!node || node === document.body || index === -1) continue;
      if (seenNodes.has(node)) continue;
      seenNodes.add(node);

      candidates.push({
        node,
        score: index === 0 ? 100 : 0,
        text: targetText,
      });
    }

    if (candidates.length > 0) break;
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
      bestToc.node.scrollIntoView({ behavior: "auto", block: "center" });
    }

    if (bestMain) {
      // Scroll to and highlight the article in the main content area
      bestMain.node.scrollIntoView({ behavior: "auto", block: "center" });
      applyPremiumHighlight(bestMain.node, bestMain.text);
    } else if (bestToc && !bestMain) {
      // If only TOC found, highlight it there as fallback
      applyPremiumHighlight(bestToc.node, bestToc.text);
    }

    if (jumpTimeout) clearTimeout(jumpTimeout);
  } else {
    console.log(
      `Article targets ${JSON.stringify(targets)} not found. (Input: "${input}")`,
    );
  }
}

function ensureHighlightStyleSheet() {
  highlightSheet ??= createStyleSheet(`
    ::highlight(${JUMP_HIGHLIGHT_NAME}) {
      background-color: rgba(255, 230, 0, 0.45);
      color: #1a1a1a;
      text-decoration: underline 2px rgba(217, 155, 0, 0.8);
      text-shadow: 0 0 12px rgba(255, 215, 0, 0.3);
    }
  `);
  adoptStyleSheet(highlightSheet);
}

/**
 * 指定したテキストのみをハイライトする
 */
function applyPremiumHighlight(node: HTMLElement, searchText: string) {
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  let currentNode = walker.nextNode();
  while (currentNode) {
    textNodes.push(currentNode as Text);
    currentNode = walker.nextNode();
  }
  const first = textNodes[0];
  const last = textNodes.at(-1);
  if (!first || !last) return;

  const fullText = textNodes.map((tn) => tn.data).join("");
  const escapedText = Array.from(searchText, (c) => RegExp.escape(c)).join(
    "\\s*",
  );
  const match = new RegExp(escapedText, "i").exec(fullText);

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

  ensureHighlightStyleSheet();
  if (highlightTimeout !== undefined) {
    window.clearTimeout(highlightTimeout);
  }
  CSS.highlights.delete(JUMP_HIGHLIGHT_NAME);
  CSS.highlights.set(JUMP_HIGHLIGHT_NAME, new Highlight(range));

  highlightTimeout = window.setTimeout(() => {
    CSS.highlights.delete(JUMP_HIGHLIGHT_NAME);
    highlightTimeout = undefined;
  }, 2000);
}

function triggerAutoJump() {
  if (jumpTimeout) clearTimeout(jumpTimeout);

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

    const target = e.target as HTMLElement | null;
    if (
      !target ||
      ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) ||
      target.isContentEditable
    ) {
      return;
    }

    if (/^[0-9 ]$/.test(e.key)) {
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
      if (jumpTimeout) clearTimeout(jumpTimeout);
    }
  } catch (err) {
    console.warn("[jump] keydown handler error:", err);
  }
});
