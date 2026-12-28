import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';

const { window } = new JSDOM();
const { document } = window;
for (const name of ['Node', 'HTMLLabelElement', 'HTMLInputElement', 'HTMLButtonElement',
                    'HTMLMeterElement', 'HTMLProgressElement', 'HTMLOutputElement',
                    'HTMLSelectElement', 'HTMLTextAreaElement']) globalThis[name] = window[name];
const { jsdomLabelGetters } = await import('./labels.ts');

const tags = ['input', 'select', 'textarea', 'button', 'meter', 'progress', 'output'];
let checks = 0;
function compare(control) {
  const getter = jsdomLabelGetters.get(Object.getPrototypeOf(control));
  const native = getter.call(control);
  const snapshot = control.labels;
  assert.equal(snapshot === null, native === null);
  if (native) {
    assert.equal(snapshot.length, native.length);
    native.forEach((value, i) => assert.equal(snapshot.item(i), value));
    assert.equal(snapshot.item(native.length), null);
  }
  checks++;
}

const initial = document.createElement('label');
const child = initial.appendChild(document.createElement('input'));
compare(child);
document.body.append(initial);
compare(child);
initial.remove();
compare(child);

const group = document.createElement('div');
group.innerHTML = '<label for="job">job</label><input id="job">';
const job = group.querySelector('input');
compare(job);
document.body.append(group);
document.body.append(job);
compare(job);

// Queue editor rows with wrapping labels, explicit references and repeated IDs.
for (const count of [1, 8, 64, 256]) {
  const form = document.createElement('form');
  document.body.replaceChildren(form);
  const controls = [];
  for (let i = 0; i < count; i++) {
    for (const tag of tags) {
      const field = document.createElement(tag);
      field.id = tag + '-' + i;
      const wrapper = document.createElement('label');
      wrapper.append(field);
      const label = document.createElement('label');
      label.htmlFor = field.id;
      if (count <= 8 || i === 0) form.append(label);
      form.append(wrapper);
      controls.push(field);
    }
  }
  controls.forEach(compare);
  for (const field of controls) field.id = field.localName;
  controls.forEach(compare);
  form.remove();
  for (const field of controls) {
    field.removeAttribute('id');
    if (field.localName === 'input') field.type = 'hidden';
    compare(field);
  }
}
window.close();
assert.equal(checks, 6914);
console.log(checks, 'label snapshots matched jsdom');
