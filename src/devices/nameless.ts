/**
 * A name for a control the page gives none, run on the control itself.
 * A check box, radio button or switch takes the text beside it, if that text is its alone. Anything else takes what the page's code calls its icon,
 * its test id or its id, marked "no label" because nobody can see that word on the page. Empty when there is nothing honest to say.
 */
export const HINT_NAME = `function(){
  const TICKS = 'input[type=checkbox],input[type=radio],[role=checkbox],[role=radio],[role=switch]';
  const LAYOUT = /^(icon|icons|svg|img|image|btn|button|link|xs|sm|md|lg|xl|[2-9]?xl|small|medium|large|fw|spin|pulse|solid|regular|light|root|wrapper|container|left|right|inline|start|end|base|size|color|primary|secondary|white|black|\\d+x?)$/;
  const words = (raw) => String(raw || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[-_.\\s]+/g, ' ').trim().toLowerCase();
  const tidy = (raw) => {
    if (/[:;,«»%]/.test(raw || '')) return '';
    const said = words(raw).replace(/^(icon|ic|i) | icon$/g, '');
    // An id or file name with a long number or a hash in it was made by a machine.
    if (said.length < 3 || said.length > 40 || !/^[a-z]/.test(said) || /\\d{2,}|[a-z]\\d|\\d[a-z]/.test(said)) return '';
    return said.split(' ').every((w) => LAYOUT.test(w)) ? '' : said;
  };
  if (this.matches(TICKS)) {
    for (let at = this.parentElement, up = 0; at && at !== document.body && up < 4; at = at.parentElement, up++) {
      if (at.querySelectorAll(TICKS).length > 1) return '';
      const text = (at.innerText || '').trim().replace(/\\s+/g, ' ');
      if (text) return text.length <= 80 ? text : '';
    }
    return '';
  }
  const icons = [...this.querySelectorAll('svg,i,span,img,use')].slice(0, 12);
  const found = () => {
    for (const el of icons) {
      const use = el.localName === 'use' ? (el.getAttribute('href') || el.getAttribute('xlink:href') || '').split('#')[1] : '';
      const file = el.localName === 'img' && !/^data:/.test(el.getAttribute('src') || '') ? (el.getAttribute('src') || '').split(/[?#]/)[0].split('/').pop().replace(/\\.\\w+$/, '') : '';
      const said = tidy(use) || tidy(el.dataset.icon) || tidy(el.dataset.lucide) || tidy(el.dataset.testid) || tidy(file);
      if (said) return said;
      for (const name of el.classList) {
        const icon = /^(?:fa|bi|mdi|ti|ri|lucide|glyphicon|icon|octicon|codicon|ph|tabler-icon)-(.+)$/.exec(name);
        if (icon && tidy(icon[1])) return tidy(icon[1]);
      }
    }
    return tidy(this.dataset.testid) || tidy(this.dataset.action) || (/^(radix|headlessui|ember|react|mui|ext|yui|gwt)/i.test(this.id) ? '' : tidy(this.id));
  };
  const said = found();
  return said ? 'no label (' + said + ')' : '';
}`;

/** Icon fonts put a character from the private range where a word should be. */
export const hasNoName = (name: string) => !name.replace(/[\s\p{Co}]/gu, '');
