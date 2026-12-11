/**
 * Yields the text nodes under the root in document order, skipping the
 * subtrees of the elements that `isExcluded` returns true for.
 */
export function* walkTextNodes(
	root: Node,
	isExcluded?: (element: Element) => boolean,
): Generator<Text> {
	const walker = document.createTreeWalker(
		root,
		isExcluded
			? NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT
			: NodeFilter.SHOW_TEXT,
		(node) => {
			if (node instanceof Element) {
				return isExcluded?.(node)
					? NodeFilter.FILTER_REJECT
					: NodeFilter.FILTER_SKIP;
			}
			return NodeFilter.FILTER_ACCEPT;
		},
	);

	for (let node = walker.nextNode(); node; node = walker.nextNode()) {
		if (node instanceof Text) yield node;
	}
}
