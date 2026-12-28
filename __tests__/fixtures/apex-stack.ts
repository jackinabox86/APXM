/**
 * Scripted APEX mobile Stack fixture driving the full card-create flow:
 * Buffer header → ADD NEW CARD → command input + CREATE → card li
 * (BtnRemove removes it) → opening a card swaps the list for its buffer, and
 * STACK swaps back. Shared by the navigator and buffer-refresh engine tests.
 *
 * As in the live game (2026-12-28), BtnRemove renders only in edit mode, which
 * swaps the bottom bar for STOP EDITING.
 */
export function buildApexStack({
  existingCards = [] as string[],
  onCardOpen = (_command: string) => {},
  /** How long the server takes to confirm a CREATE. */
  createDelayMs = 0,
} = {}) {

  document.body.innerHTML = '';
  const container = document.createElement('div');
  container.id = 'container';
  document.body.appendChild(container);

  const header = document.createElement('h2');
  header.textContent = 'Buffer';
  container.appendChild(header);

  const list = document.createElement('ul');
  container.appendChild(list);

  function addCard(command: string) {
    const li = document.createElement('li');
    const sub = document.createElement('h4');
    sub.className = 'Stack__commandSubTitle___x';
    sub.textContent = command;
    li.appendChild(sub);
    li.addEventListener('click', () => {
      // Opening a card renders its buffer form in place of the list.
      const form = document.createElement('div');
      form.className = 'FormComponent__containerActive___x';
      const back = document.createElement('button');
      back.textContent = 'Stack';
      const listView = [...container.childNodes];
      back.addEventListener('click', () => container.replaceChildren(...listView));
      container.replaceChildren(form, back);
      onCardOpen(command);
    });
    list.appendChild(li);
    return li;
  }

  for (const cmd of existingCards) addCard(cmd).classList.add('user-card');

  const add = document.createElement('button');
  add.textContent = 'Add new card';
  container.appendChild(add);
  add.addEventListener('click', () => {
    const wrap = document.createElement('div');
    const field = document.createElement('div');
    field.textContent = 'Enter content command';
    const input = document.createElement('input');
    input.type = 'text';
    // jsdom has no layout — getCommandInput's visibility check needs this.
    Object.defineProperty(input, 'offsetParent', { get: () => document.body });
    field.appendChild(input);
    wrap.appendChild(field);
    const create = document.createElement('button');
    create.textContent = 'Create';
    create.addEventListener('click', () => {
      const command = input.value;
      if (createDelayMs > 0) setTimeout(() => addCard(command), createDelayMs);
      else addCard(command);
      wrap.remove();
    });
    const cancel = document.createElement('button');
    cancel.textContent = 'Cancel';
    cancel.addEventListener('click', () => wrap.remove());
    wrap.append(create, cancel);
    container.appendChild(wrap);
  });

  const edit = document.createElement('button');
  edit.textContent = 'Edit';
  container.appendChild(edit);
  edit.addEventListener('click', () => {
    for (const li of list.children) {
      const remove = document.createElement('button');
      remove.className = 'BtnRemove__btnRemove___abc';
      remove.addEventListener('click', (e) => {
        // Deleting a card does not also open it.
        e.stopPropagation();
        li.remove();
      });
      li.prepend(remove);
    }
    const stop = document.createElement('button');
    stop.textContent = 'Stop editing';
    stop.addEventListener('click', () => {
      for (const btn of list.querySelectorAll('[class*="BtnRemove"]')) btn.remove();
      stop.replaceWith(add, edit);
    });
    add.remove();
    edit.replaceWith(stop);
  });

  return { container, list };
}
