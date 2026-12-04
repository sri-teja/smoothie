import { PDFDict, PDFDocument, PDFName } from 'pdf-lib';
import { baseName, download, dropzone, field, formatBytes, h, toast } from '../lib';
import { pdfBlob } from './merge-pdf';

const TEXT_FIELDS = ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer'] as const;
type TextField = (typeof TEXT_FIELDS)[number];

const pad = (n: number) => String(n).padStart(2, '0');
const toLocalInput = (d?: Date) =>
  d && !isNaN(+d) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}` : '';

async function load(bytes: ArrayBuffer) {
  let doc: PDFDocument;
  try {
    // updateMetadata:false stops pdf-lib from stamping its own Producer/ModDate on save.
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
  } catch {
    throw new Error('Not a readable PDF');
  }
  if (doc.isEncrypted) throw new Error('This PDF is password-protected. Unlock it first.');
  return doc;
}

function infoDict(doc: PDFDocument): PDFDict | undefined {
  const ref = doc.context.trailerInfo.Info;
  const d = ref ? doc.context.lookup(ref) : undefined;
  return d instanceof PDFDict ? d : undefined;
}

export default function (root: HTMLElement, initial?: File[]) {
  let file: File | null = null;
  let bytes: ArrayBuffer | null = null;

  const inputs = Object.fromEntries(TEXT_FIELDS.map((k) =>
    [k, h('input', { class: 'input', spellcheck: false })])) as Record<TextField, HTMLInputElement>;
  const created = h('input', { class: 'input', type: 'datetime-local' });
  const modified = h('input', { class: 'input', type: 'datetime-local' });
  const info = h('div', { class: 'muted' });
  const xmpNote = h('div', { class: 'muted' });
  const save = h('button', { class: 'btn btn-dark', onclick: () => write(false) }, 'Save changes');
  const wipe = h('button', { class: 'btn btn-line', onclick: () => write(true) }, 'Remove all metadata');

  const editor = h('div', { class: 'panel panel-pad tool-body hidden' },
    info,
    h('div', { class: 'two' }, ...TEXT_FIELDS.map((k) => field(k, inputs[k]))),
    h('div', { class: 'two' }, field('Created', created), field('Modified', modified)),
    xmpNote,
    h('div', { class: 'row' }, save, wipe, h('button', { class: 'btn btn-ghost', onclick: reset }, 'Choose another')));

  const drop = dropzone({ accept: 'application/pdf,.pdf', title: 'Drop a PDF here or click to choose', hint: 'See the hidden title, author and dates, then change or wipe them.', onFiles: ([f]) => open(f) });
  root.append(drop, editor);

  async function open(f: File) {
    let doc: PDFDocument;
    try {
      bytes = await f.arrayBuffer();
      doc = await load(bytes);
    } catch (e) { toast((e as Error).message); return; }
    file = f;
    const head = new TextDecoder('latin1').decode(new Uint8Array(bytes, 0, Math.min(1024, bytes.byteLength)));
    const version = /%PDF-(\d\.\d)/.exec(head)?.[1];
    const n = doc.getPageCount();
    info.textContent = `${f.name} · ${n} page${n === 1 ? '' : 's'} · ${formatBytes(f.size)}${version ? ` · PDF ${version}` : ''}`;
    inputs.Title.value = doc.getTitle() ?? '';
    inputs.Author.value = doc.getAuthor() ?? '';
    inputs.Subject.value = doc.getSubject() ?? '';
    inputs.Keywords.value = doc.getKeywords() ?? '';
    inputs.Creator.value = doc.getCreator() ?? '';
    inputs.Producer.value = doc.getProducer() ?? '';
    created.value = toLocalInput(doc.getCreationDate());
    modified.value = toLocalInput(doc.getModificationDate());
    const hasXmp = doc.catalog.has(PDFName.of('Metadata'));
    xmpNote.textContent = hasXmp
      ? 'This PDF also carries an XMP metadata block. "Remove all metadata" deletes it too.'
      : 'No XMP metadata block found.';
    drop.classList.add('hidden');
    editor.classList.remove('hidden');
  }

  function reset() {
    file = null; bytes = null;
    editor.classList.add('hidden');
    drop.classList.remove('hidden');
  }

  async function write(clean: boolean) {
    if (!file || !bytes) return;
    try {
      const doc = await load(bytes);
      const dict = infoDict(doc);
      if (clean) {
        if (dict) for (const key of dict.keys()) dict.delete(key);
        doc.catalog.delete(PDFName.of('Metadata'));
      } else {
        const setText = (k: TextField, v: string) => {
          if (!v.trim()) { dict?.delete(PDFName.of(k)); return; }
          if (k === 'Title') doc.setTitle(v);
          else if (k === 'Author') doc.setAuthor(v);
          else if (k === 'Subject') doc.setSubject(v);
          else if (k === 'Keywords') doc.setKeywords(v.split(/\s*[,;]\s*|\s+/).filter(Boolean));
          else if (k === 'Creator') doc.setCreator(v);
          else doc.setProducer(v);
        };
        TEXT_FIELDS.forEach((k) => setText(k, inputs[k].value));
        const setDate = (input: HTMLInputElement, key: string, set: (d: Date) => void) => {
          const d = input.value ? new Date(input.value) : null;
          if (d && !isNaN(+d)) set(d);
          else dict?.delete(PDFName.of(key));
        };
        setDate(created, 'CreationDate', (d) => doc.setCreationDate(d));
        setDate(modified, 'ModDate', (d) => doc.setModificationDate(d));
      }
      const out = await doc.save({ updateFieldAppearances: false });
      download(pdfBlob(out), `${baseName(file.name)}-${clean ? 'clean' : 'edited'}.pdf`);
      toast(clean ? 'Metadata removed' : 'Metadata saved');
      if (clean) {
        TEXT_FIELDS.forEach((k) => { inputs[k].value = ''; });
        created.value = modified.value = '';
        xmpNote.textContent = 'No XMP metadata block found.';
      }
    } catch (e) {
      toast((e as Error).message || 'Could not save this PDF');
    }
  }

  if (initial?.[0]) open(initial[0]);
}
