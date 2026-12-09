import { convertJapaneseNumeralToNumber } from "./converter.ts";
import { KANJI_NUM_REGEX } from "./numeral-converter.ts";

// Elements to exclude from conversion
const EXCLUDED_SELECTOR = "script, style, noscript, textarea, input, code, pre";

const processedNodes = new WeakSet<Node>();

function shouldProcessNode(node: Node): boolean {
  if (node.nodeType !== Node.TEXT_NODE || processedNodes.has(node)) {
    return false;
  }
  const parent = node.parentElement;
  if (!parent) return false;
  if (parent.isContentEditable) return false;
  if (parent.closest(EXCLUDED_SELECTOR)) return false;
  return true;
}

function convertTextNode(node: Node) {
  const text = node.textContent;
  if (!text) return;

  if (KANJI_NUM_REGEX.test(text) || text.includes("箇月")) {
    const newText = convertJapaneseNumeralToNumber(text);
    if (newText !== text) {
      node.textContent = newText;
      processedNodes.add(node);
    }
  }
}

function walkAndConvert(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (shouldProcessNode(root)) {
      convertTextNode(root);
    }
    return;
  }

  const walker = document.createTreeWalker(
    root,
    NodeFilter.SHOW_TEXT,
    (node) =>
      shouldProcessNode(node)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_REJECT,
  );

  let node = walker.nextNode();
  while (node) {
    convertTextNode(node);
    node = walker.nextNode();
  }
}

// Initial conversion
walkAndConvert(document.body);

// Observe changes with debounce/batching if needed, but for now just optimize the handlers
const observer = new MutationObserver((mutations) => {
  for (const mutation of mutations) {
    if (mutation.type === "childList") {
      for (const node of mutation.addedNodes) {
        walkAndConvert(node);
      }
    } else if (mutation.type === "characterData") {
      // If text content changed, we might need to re-process
      processedNodes.delete(mutation.target);
      if (shouldProcessNode(mutation.target)) {
        convertTextNode(mutation.target);
      }
    }
  }
});

observer.observe(document.body, {
  childList: true,
  subtree: true,
  characterData: true,
});
