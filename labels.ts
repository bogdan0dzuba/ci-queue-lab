type Labelable = HTMLElement & { readonly labels: NodeListOf<HTMLLabelElement> | null };

/** jsdom's own getters, kept so that a test can compare the two answers. */
export const jsdomLabelGetters = new Map<object, (this: Element) => NodeListOf<HTMLLabelElement> | null>();

// jsdom 26 binds its live collection to the root at first non-hidden access.
const roots = new WeakMap<Element, Node>();

for (const type of [HTMLButtonElement, HTMLInputElement, HTMLMeterElement, HTMLOutputElement,
  HTMLProgressElement, HTMLSelectElement, HTMLTextAreaElement]) {
  const own = Object.getOwnPropertyDescriptor(type.prototype, 'labels');
  if (!own?.get) throw new Error(`${type.name}.labels has no getter to replace`);
  jsdomLabelGetters.set(type.prototype, own.get);
  Object.defineProperty(type.prototype, 'labels', {
    ...own,
    get(this: Labelable) {
      // For ordinary fields, avoid creating the native list that scans the entire document.
      if (this instanceof HTMLInputElement && this.type === 'hidden') return null;
      const root = this.getRootNode();
      if (!roots.has(this)) roots.set(this, root);
      const first = roots.get(this)!;
      // A detached initial root may later be only part of the tree. Keep
      // jsdom's original live collection for those unusual controls.
      if (first.nodeType !== Node.DOCUMENT_NODE) return own.get!.call(this);
      if (first !== root) return Object.assign([], { item: () => null });
      const found = new Set<HTMLLabelElement>();
      for (let up = this.parentElement; up; up = up.parentElement) if (up instanceof HTMLLabelElement) found.add(up);
      if (this.id) {
        for (const label of (root as Document).querySelectorAll('label[for]')) if (label.getAttribute('for') === this.id) found.add(label as HTMLLabelElement);
      }
      const labels = [...found].filter(label => label.control === this)
        .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1);
      return Object.assign(labels, { item: (index: number) => labels[index] ?? null });
    },
  });
}
