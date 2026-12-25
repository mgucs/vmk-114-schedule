// The Atom ships both system and explicit colour modes. VMK chooses its own
// scheme, and the async stylesheet stays in the document after a theme switch.
const scope = ':root[data-liquid][data-liquid-kit][data-style=glass]';
export default {
  postcssPlugin: 'vmk-liquid-glass',
  Once(root) {
    if (!root.source?.input.file?.replaceAll('\\', '/').endsWith('/@zakisheriff/liquid-glass/dist/index.css')) return;
    root.walkAtRules('media', rule => {
      if (rule.params.includes('prefers-color-scheme')) rule.remove();
    });
    root.walkAtRules('keyframes', rule => rule.remove());
    root.walkRules(rule => {
      if (rule.selector === ':where(:root, [data-theme=light])') rule.selector = scope;
      else if (rule.selector === ':where([data-theme=dark])') rule.selector = scope + '[data-scheme=dark]';
      else if (/\.lg-(agent|alert|sheet|input|menu)/.test(rule.selector)) rule.remove();
      else rule.selectors = rule.selectors.map(s => s.startsWith('html[')
        ? s.replace(/^html/, scope) : scope + ' ' + s);
    });
  },
};
