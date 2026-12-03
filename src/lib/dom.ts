type Child = Node | string | number | null | undefined | false;
type EventMap = Record<string, EventListener>;

export interface ElementProps {
  class?: string;
  text?: string;
  attrs?: Record<string, string | number | boolean | null | undefined>;
  dataset?: Record<string, string>;
  on?: EventMap;
  style?: Record<string, string>;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: ElementProps = {},
  ...children: Array<Child | Child[]>
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (props.class) node.className = props.class;
  if (props.text !== undefined) node.textContent = props.text;
  for (const [key, value] of Object.entries(props.attrs ?? {})) {
    if (value === null || value === undefined || value === false) continue;
    node.setAttribute(key, value === true ? '' : String(value));
  }
  for (const [key, value] of Object.entries(props.dataset ?? {})) node.dataset[key] = value;
  for (const [key, value] of Object.entries(props.style ?? {})) node.style.setProperty(key, value);
  for (const [key, handler] of Object.entries(props.on ?? {})) node.addEventListener(key, handler);
  append(node, ...children);
  return node;
}

export function append(parent: Node, ...children: Array<Child | Child[]>): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) {
      append(parent, ...child);
      continue;
    }
    parent.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
  }
}

export function clear(node: Element): void {
  while (node.firstChild) node.removeChild(node.firstChild);
}

export function mount(target: Element, node: Node): void {
  clear(target);
  target.appendChild(node);
}

export function setBusy(button: HTMLButtonElement, busy: boolean, label = ''): void {
  button.disabled = busy;
  button.setAttribute('aria-busy', String(busy));
  if (label) button.setAttribute('aria-label', label);
  let spinner = button.querySelector<HTMLElement>('.btn__spinner');
  if (busy) {
    if (!spinner) {
      spinner = el('span', { class: 'btn__spinner' }, el('span', { class: 'spinner', attrs: { 'aria-hidden': 'true' } }));
      button.appendChild(spinner);
    }
  } else if (spinner) {
    spinner.remove();
  }
}

export function button(
  label: string,
  variant: 'primary' | 'secondary' | 'ghost' | 'danger' | 'on-balance' = 'primary',
  props: ElementProps = {},
): HTMLButtonElement {
  const node = el(
    'button',
    { ...props, class: `btn btn--${variant}${props.class ? ` ${props.class}` : ''}`, attrs: { type: 'button', ...props.attrs } },
    el('span', { class: 'btn__label', text: label }),
  );
  return node;
}

export function linkButton(
  href: string,
  label: string,
  variant: 'primary' | 'secondary' | 'ghost' | 'on-balance' = 'primary',
  props: ElementProps = {},
): HTMLAnchorElement {
  return el(
    'a',
    { ...props, class: `btn btn--${variant}${props.class ? ` ${props.class}` : ''}`, attrs: { href, ...props.attrs } },
    el('span', { class: 'btn__label', text: label }),
  );
}

