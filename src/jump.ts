import { arabicToJapanese } from "./numeral-converter.ts";

const JUMP_HIGHLIGHT_NAME = "egov-jump";
const HUD_BLINK_ANIMATION_NAME = "egov-jump-blink";

let inputBuffer = "";
let inputTimeout: number | undefined;
let jumpTimeout: number | undefined;
let highlightTimeout: number | undefined;
let highlightSheet: CSSStyleSheet | null = null;
let hudSheet: CSSStyleSheet | null = null;
let hudElement: HTMLDivElement | null = null;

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
function getOrCreateHUD(): HTMLDivElement {
  // SPA の DOM 再レンダリングで HUD が切り離されている場合はリセット
  if (hudElement && !hudElement.isConnected) {
    hudElement = null;
  }
  if (hudElement) return hudElement;

  hudElement = document.createElement("div");
  hudElement.id = "easy-egov-jump-hud";
  Object.assign(hudElement.style, {
    position: "fixed",
    bottom: "60px",
    left: "50%",
    transform: "translateX(-50%) translateY(30px)",
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    backdropFilter: "blur(20px) saturate(180%)",
    padding: "16px 32px",
    borderRadius: "24px",
    boxShadow: "0 20px 40px rgba(0, 0, 0, 0.1), 0 1px 2px rgba(0, 0, 0, 0.05)",
    border: "1px solid rgba(255, 255, 255, 0.5)",
    color: "#1a1a1a",
    fontSize: "24px",
    fontWeight: "700",
    fontFamily: '"Outfit", "Inter", "Roboto", sans-serif',
    zIndex: "10000",
    display: "flex",
    alignItems: "baseline",
    gap: "16px",
    opacity: "0",
    transition: "all 0.4s cubic-bezier(0.23, 1, 0.32, 1)",
    pointerEvents: "none",
    letterSpacing: "-0.02em",
    scale: "0.9",
  });

  hudElement.innerHTML = `
    <span style="opacity: 0.4; font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.1em;">Jump to</span>
    <div id="easy-egov-jump-text-container" style="display: flex; align-items: baseline; gap: 4px;">
      <span id="easy-egov-jump-text"></span>
      <span id="easy-egov-jump-cursor" style="width: 2px; height: 24px; background: #007AFF; display: inline-block; animation: ${HUD_BLINK_ANIMATION_NAME} 1s infinite; margin-left: 4px;"></span>
    </div>
  `;

  hudSheet ??= createStyleSheet(`
    @keyframes ${HUD_BLINK_ANIMATION_NAME} {
      0%, 100% { opacity: 1; }
      50% { opacity: 0; }
    }
    #easy-egov-jump-text {
      background: linear-gradient(135deg, #1a1a1a 0%, #4a4a4a 100%);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
    }
  `);
  adoptStyleSheet(hudSheet);

  if (document.body) {
    document.body.appendChild(hudElement);
  } else {
    hudElement = null;
    throw new Error("document.body is not available");
  }
  return hudElement;
}

/**
 * HUDの表示を更新する
 */
function updateHUD(text: string) {
  try {
    const hud = getOrCreateHUD();
    // HUD 内の span を直接参照（getElementById は detach 後に null を返すため）
    const textEl = hud.querySelector<HTMLElement>("#easy-egov-jump-text");

    if (text.length > 0) {
      const parts = text.trim().split(/\s+/);
      const main = parts[0] || "";
      const sub = parts.slice(1).join("の");
      const display = `第${main}条${sub ? `の${sub}` : ""}`;

      if (textEl) textEl.textContent = display;
      hud.style.opacity = "1";
      hud.style.transform = "translateX(-50%) translateY(0)";
      hud.style.scale = "1";
    } else {
      hud.style.opacity = "0";
      hud.style.transform = "translateX(-50%) translateY(30px)";
      hud.style.scale = "0.9";
    }
  } catch (err) {
    console.warn("[jump] updateHUD error:", err);
    hudElement = null;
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

  for (const targetText of targets) {
    // 1. Try to find by class ArticleTitle, ParagraphNum, or paragraphtitle (reliable)
    const classXpath = `//*[(contains(@class, "ArticleTitle") or contains(@class, "ParagraphNum") or contains(@class, "paragraphtitle")) and contains(., "${targetText}")]`;
    const classResult = document.evaluate(
      classXpath,
      document,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null,
    );

    for (let i = 0; i < classResult.snapshotLength; i++) {
      const node = classResult.snapshotItem(i) as HTMLElement;
      if (node.closest("a")) continue;

      const normalizedText = (node.textContent || "").replace(/[\s,]/g, "");
      const index = normalizedText.indexOf(targetText);
      if (index === -1) continue;

      // Check if it's a prefix
      const nextChar = normalizedText[index + targetText.length];
      if (nextChar && /[0-9０-９の]/.test(nextChar)) continue;

      let score = 0;
      const classAttr = node.getAttribute("class") || "";
      if (
        classAttr.includes("ArticleTitle") ||
        classAttr.includes("paragraphtitle")
      )
        score += 1000;
      if (classAttr.includes("ParagraphNum")) score += 500;
      if (index === 0) score += 2000;

      candidates.push({ node, score, text: targetText });
    }

    if (candidates.length > 0) break;

    // 2. Fallback to general search
    const generalXpath = `//*[not(self::script) and not(self::style) and contains(., "${targetText}")]`;
    const generalResult = document.evaluate(
      generalXpath,
      document,
      null,
      XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
      null,
    );

    for (let i = 0; i < generalResult.snapshotLength; i++) {
      const node = generalResult.snapshotItem(i) as HTMLElement;
      if (node.closest("a")) continue;

      const normalizedText = (node.textContent || "").replace(/[\s,]/g, "");
      const index = normalizedText.indexOf(targetText);
      if (index === -1) continue;

      const nextChar = normalizedText[index + targetText.length];
      if (nextChar && /[0-9０-９の]/.test(nextChar)) continue;

      // Take it if it's the first one, but try to find a child if it's a large container
      let bestChild = node;
      const children = node.querySelectorAll("*");
      for (const child of children) {
        const childText = (child.textContent || "").replace(/[\s,]/g, "");
        const cIndex = childText.indexOf(targetText);
        if (cIndex !== -1) {
          const cNextChar = childText[cIndex + targetText.length];
          if (!(cNextChar && /[0-9０-９の]/.test(cNextChar))) {
            bestChild = child as HTMLElement;
          }
        }
      }

      candidates.push({
        node: bestChild,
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
