import { el } from './dom';

export interface Choice {
  id: string;
  label: string;
  /** `primary`: the safe, expected answer. `danger`: loses something. */
  kind?: 'primary' | 'danger';
}

export interface Question {
  title: string;
  /** Paragraphs under the title. */
  text?: string[];
  choices: Choice[];
  /** The answer when the singer taps beside the dialog. */
  dismiss: string;
}

/**
 * A question in the app's own style instead of the browser's box. One at a
 * time: a second question waits until the first is answered.
 */
let queue: Promise<unknown> = Promise.resolve();

export function ask(question: Question): Promise<string> {
  const next = queue.then(() => show(question));
  queue = next;
  return next;
}

function show(question: Question): Promise<string> {
  return new Promise((resolve) => {
    const back = el('div', 'overlay dialog-back');
    const box = el('div', 'dialog');
    box.setAttribute('role', 'alertdialog');
    box.appendChild(el('h2', 'dialog-title', question.title));
    (question.text || []).forEach((line) => box.appendChild(el('p', 'dialog-text', line)));
    const row = el('div', 'dialog-choices');
    const answer = (id: string): void => {
      if (back.parentNode) back.parentNode.removeChild(back);
      resolve(id);
    };
    question.choices.forEach((choice) => {
      const node = el('button', 'pill' + (choice.kind ? ' ' + (choice.kind === 'danger' ? 'delete' : 'primary') : ''), choice.label);
      node.type = 'button';
      node.addEventListener('click', () => answer(choice.id));
      row.appendChild(node);
    });
    box.appendChild(row);
    back.appendChild(box);
    back.addEventListener('click', (event) => {
      if (event.target === back) answer(question.dismiss);
    });
    const active = document.activeElement as HTMLElement | null;
    if (active && active.blur) active.blur();
    document.body.appendChild(back);
  });
}

/** A yes or no question. Resolves true for `yes`. */
export function confirmAsk(title: string, text: string[], yes: string, no: string, danger?: boolean): Promise<boolean> {
  return ask({
    title,
    text,
    choices: [
      { id: 'no', label: no, kind: danger ? 'primary' : undefined },
      { id: 'yes', label: yes, kind: danger ? 'danger' : 'primary' },
    ],
    dismiss: 'no',
  }).then((id) => id === 'yes');
}
