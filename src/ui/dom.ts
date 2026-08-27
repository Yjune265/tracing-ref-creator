/** Tiny DOM helpers so the panels read like markup instead of boilerplate. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Partial<HTMLElementTagNameMap[K]> & { class?: string; text?: string } = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  const { class: className, text, ...rest } = props as Record<string, unknown> & { class?: string; text?: string };
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  Object.assign(node, rest);
  for (const child of children) node.append(child);
  return node;
}

export function qs<T extends Element = HTMLElement>(selector: string): T {
  const node = document.querySelector<T>(selector);
  if (!node) throw new Error(`missing element: ${selector}`);
  return node;
}

export interface NumberFieldOptions {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onInput: (value: number) => void;
}

/** A labelled slider paired with a number box, kept in sync both ways. */
export function numberField({ label, value, min, max, step = 1, onInput }: NumberFieldOptions): HTMLElement {
  const range = el('input', { type: 'range' });
  range.min = String(min);
  range.max = String(max);
  range.step = String(step);
  range.value = String(value);

  const box = el('input', { type: 'number', class: 'num' });
  box.min = String(min);
  box.max = String(max);
  box.step = String(step);
  box.value = String(Math.round(value * 10) / 10);

  const emit = (raw: number, sync: HTMLInputElement) => {
    const clamped = Math.min(max, Math.max(min, Number.isFinite(raw) ? raw : 0));
    sync.value = String(Math.round(clamped * 10) / 10);
    onInput(clamped);
  };
  range.addEventListener('input', () => emit(Number(range.value), box));
  box.addEventListener('change', () => emit(Number(box.value), range));

  const row = el('div', { class: 'axis-row' }, [el('b', { text: label }), range, box]);
  (row as HTMLElement & { sync?: (v: number) => void }).sync = (v: number) => {
    range.value = String(v);
    box.value = String(Math.round(v * 10) / 10);
  };
  return row;
}

export function selectField(
  label: string,
  options: { value: string; label: string }[],
  value: string,
  onChange: (value: string) => void,
): HTMLElement {
  const select = el('select');
  for (const opt of options) {
    const option = el('option', { value: opt.value, text: opt.label });
    select.append(option);
  }
  select.value = value;
  select.addEventListener('change', () => onChange(select.value));
  return el('label', { class: 'field' }, [el('span', {}, [label]), select]);
}

export function buttonRow(buttons: { label: string; onClick: () => void; title?: string }[]): HTMLElement {
  return el(
    'div',
    { class: 'mini-row' },
    buttons.map((b) => {
      const btn = el('button', { text: b.label, title: b.title ?? b.label });
      btn.addEventListener('click', b.onClick);
      return btn;
    }),
  );
}
