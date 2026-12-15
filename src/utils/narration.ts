import type { CursorGranularity } from '../types';

export interface NarrationBlock {
  element: HTMLElement;
  text: string;
  sourceOffset: number;
}

const BLOCK_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, figcaption, td, th';

export function buildNarrationBlocks(document: Document): NarrationBlock[] {
  const elements = Array.from(document.body?.querySelectorAll<HTMLElement>(BLOCK_SELECTOR) ?? []);
  return elements
    .filter((element) => {
      if (element.closest('[aria-hidden="true"], nav, script, style, noscript')) return false;
      const childBlock = Array.from(element.children).some((child) => child.matches(BLOCK_SELECTOR));
      return !childBlock;
    })
    .map((element) => {
      const raw = element.textContent ?? '';
      const text = raw.trim();
      return { element, text, sourceOffset: text ? raw.indexOf(text) : 0 };
    })
    .filter((block) => block.text.length > 0);
}

export function ensureNarrationStyles(document: Document): void {
  if (document.getElementById('pra-narration-style')) return;
  const style = document.createElement('style');
  style.id = 'pra-narration-style';
  style.textContent = `
    .pra-tts-block {
      background: rgba(214, 155, 85, .22) !important;
      outline: 2px solid rgba(166, 103, 33, .38) !important;
      border-radius: .2em !important;
    }
    ::highlight(pra-tts-cursor) {
      background: rgba(214, 155, 85, .42);
      color: inherit;
    }
  `;
  document.head.appendChild(style);
}

export function clearNarrationHighlight(document?: Document): void {
  if (!document) return;
  document.querySelectorAll('.pra-tts-block').forEach((element) => element.classList.remove('pra-tts-block'));
  const view = document.defaultView as (Window & { CSS?: { highlights?: Map<string, unknown> } }) | null;
  view?.CSS?.highlights?.delete('pra-tts-cursor');
}

function segmentAt(text: string, index: number, granularity: 'word' | 'sentence'): { start: number; end: number } {
  const safeIndex = Math.min(Math.max(0, index), Math.max(0, text.length - 1));
  if ('Segmenter' in Intl) {
    const segmenter = new Intl.Segmenter(undefined, { granularity });
    const segments = segmenter.segment(text);
    for (const segment of segments) {
      const start = segment.index;
      const end = start + segment.segment.length;
      if (safeIndex >= start && safeIndex < end) return { start, end };
    }
  }

  if (granularity === 'word') {
    const before = text.slice(0, safeIndex + 1).search(/\S+$/);
    const start = before < 0 ? safeIndex : before;
    const relativeEnd = text.slice(safeIndex).search(/\s/);
    const end = relativeEnd < 0 ? text.length : safeIndex + relativeEnd;
    return { start, end: Math.max(start + 1, end) };
  }

  const left = Math.max(text.lastIndexOf('.', safeIndex - 1), text.lastIndexOf('!', safeIndex - 1), text.lastIndexOf('?', safeIndex - 1));
  const candidates = [text.indexOf('.', safeIndex), text.indexOf('!', safeIndex), text.indexOf('?', safeIndex)].filter((value) => value >= 0);
  const right = candidates.length > 0 ? Math.min(...candidates) + 1 : text.length;
  return { start: left + 1, end: right };
}

function rangeForOffsets(block: NarrationBlock, start: number, end: number): Range | undefined {
  const document = block.element.ownerDocument;
  const walker = document.createTreeWalker(block.element, NodeFilter.SHOW_TEXT);
  const sourceStart = block.sourceOffset + start;
  const sourceEnd = block.sourceOffset + end;
  let offset = 0;
  let startNode: Text | undefined;
  let endNode: Text | undefined;
  let startOffset = 0;
  let endOffset = 0;

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const nextOffset = offset + node.data.length;
    if (!startNode && sourceStart >= offset && sourceStart <= nextOffset) {
      startNode = node;
      startOffset = Math.min(node.data.length, sourceStart - offset);
    }
    if (sourceEnd >= offset && sourceEnd <= nextOffset) {
      endNode = node;
      endOffset = Math.min(node.data.length, sourceEnd - offset);
      break;
    }
    offset = nextOffset;
  }

  if (!startNode) return undefined;
  if (!endNode) {
    endNode = startNode;
    endOffset = startNode.data.length;
  }
  const range = document.createRange();
  range.setStart(startNode, startOffset);
  range.setEnd(endNode, Math.max(startNode === endNode ? startOffset + 1 : 0, endOffset));
  return range;
}

export function highlightNarration(
  block: NarrationBlock,
  charIndex: number,
  granularity: CursorGranularity,
  enabled: boolean
): void {
  const document = block.element.ownerDocument;

  /*
   * Eliminem el ressaltat anterior, si n'hi havia.
   */
  clearNarrationHighlight(document);

  /*
   * L'autoscroll és independent del cursor visual.
   *
   * Per tant, encara que l'usuari tingui desactivat
   * el ressaltat, mantenim visible el fragment que
   * s'està llegint.
   */

  /*
   * Si el cursor està desactivat, no ressaltem res,
   * però l'autoscroll anterior sí que s'ha executat.
   */
  if (!enabled) {
    return;
  }

  ensureNarrationStyles(document);

  if (granularity === 'paragraph') {
    block.element.classList.add('pra-tts-block');
    return;
  }

  const boundaries = segmentAt(
    block.text,
    charIndex,
    granularity
  );

  const range = rangeForOffsets(
    block,
    boundaries.start,
    boundaries.end
  );

  const view = document.defaultView as unknown as {
    Highlight?: new (...ranges: Range[]) => unknown;
    CSS?: {
      highlights?: Map<string, unknown>;
    };
  };

  if (
    range &&
    view.Highlight &&
    view.CSS?.highlights
  ) {
    view.CSS.highlights.set(
      'pra-tts-cursor',
      new view.Highlight(range)
    );
  } else {
    block.element.classList.add('pra-tts-block');
  }
}

export interface NarrationClickPosition {
  blockIndex: number;
  charIndex: number;
}

export function narrationPositionFromPoint(
  document: Document,
  blocks: NarrationBlock[],
  clientX: number,
  clientY: number
): NarrationClickPosition | undefined {
  const pointDocument = document as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number
    ) => {
      offsetNode: Node;
      offset: number;
    } | null;

    caretRangeFromPoint?: (
      x: number,
      y: number
    ) => Range | null;
  };

  /*
   * Firefox utilitza principalment caretPositionFromPoint.
   * Chrome, Edge i altres navegadors poden utilitzar caretRangeFromPoint.
   */
  const caretPosition = pointDocument.caretPositionFromPoint?.(
    clientX,
    clientY
  );

  const caretRange = caretPosition
    ? undefined
    : pointDocument.caretRangeFromPoint?.(
        clientX,
        clientY
      );

  const node =
    caretPosition?.offsetNode ??
    caretRange?.startContainer;

  const nodeOffset =
    caretPosition?.offset ??
    caretRange?.startOffset;

  if (!node || nodeOffset === undefined) {
    return undefined;
  }

  /*
   * Busquem a quin paràgraf, títol o bloc de narració
   * pertany el punt que ha clicat l'usuari.
   */
  const blockIndex = blocks.findIndex((block) =>
    block.element.contains(node)
  );

  if (blockIndex < 0) {
    return undefined;
  }

  const block = blocks[blockIndex];

  if (!block) {
    return undefined;
  }

  /*
   * Calculem quants caràcters hi ha des del principi
   * del bloc fins al punt exacte clicat.
   */
  const range = document.createRange();
  range.selectNodeContents(block.element);

  try {
    range.setEnd(node, nodeOffset);
  } catch {
    return {
      blockIndex,
      charIndex: 0
    };
  }

  const rawOffset = range.toString().length;

  /*
   * sourceOffset corregeix els espais inicials eliminats
   * quan es construeix el text de narració.
   */
  const charIndex = Math.min(
    block.text.length,
    Math.max(
      0,
      rawOffset - block.sourceOffset
    )
  );

  return {
    blockIndex,
    charIndex
  };
}
