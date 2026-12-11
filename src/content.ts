import { convertJapaneseNumeralToNumber } from "./converter.ts";
import { KANJI_NUM_REGEX } from "./numeral-converter.ts";
import { walkTextNodes } from "./text-nodes.ts";

// Elements to exclude from conversion
const EXCLUDED_SELECTOR = "script, style, noscript, textarea, code, pre";

const convertedTexts = new WeakMap<Text, string>();

function isInExcludedSubtree(element: Element | null): boolean {
	return (
		!element ||
		(element instanceof HTMLElement && element.isContentEditable) ||
		element.closest(EXCLUDED_SELECTOR) !== null
	);
}

function convertTextNode(node: Text) {
	const text = node.data;
	if (convertedTexts.get(node) === text) return;
	if (!KANJI_NUM_REGEX.test(text) && !text.includes("箇月")) return;

	const newText = convertJapaneseNumeralToNumber(text);
	convertedTexts.set(node, newText);
	if (newText !== text) {
		node.data = newText;
	}
}

function walkAndConvert(root: Node) {
	if (!root.isConnected) return;

	if (root instanceof Text) {
		if (!isInExcludedSubtree(root.parentElement)) {
			convertTextNode(root);
		}
		return;
	}

	if (!(root instanceof Element) || isInExcludedSubtree(root)) return;

	for (const node of walkTextNodes(root, isInExcludedSubtree)) {
		convertTextNode(node);
	}
}

// Initial conversion
walkAndConvert(document.body);

const observer = new MutationObserver((mutations) => {
	for (const mutation of mutations) {
		if (mutation.type === "childList") {
			for (const node of mutation.addedNodes) {
				walkAndConvert(node);
			}
		} else if (
			mutation.type === "characterData" &&
			mutation.target instanceof Text &&
			!isInExcludedSubtree(mutation.target.parentElement)
		) {
			convertTextNode(mutation.target);
		}
	}
});

observer.observe(document.body, {
	childList: true,
	subtree: true,
	characterData: true,
});
