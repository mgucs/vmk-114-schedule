// GlassKit 1.49 ships a single stylesheet including a global reset, dark :root
// and [data-theme=light]. Only ship the components used by the Liquid Glass chunk.
// Map the two palettes onto VMK's separate scheme attribute, never the chosen theme.
const scope = ':root[data-liquid][data-liquid-kit][data-style=glass]';
const components = /\.glass-(?:btn|card|tab-bar|segmented|date-strip|badge|accordion|range|toggle|checkbox)(?=[^a-z0-9]|$)/;

export default {
  postcssPlugin: 'vmk-liquid-glass',
  Once(root) {
    if (!root.source?.input.file?.replaceAll('\\', '/').endsWith('/@jungherz-de/glasskit/glasskit.css')) return;
    root.walkAtRules('keyframes', rule => rule.remove());
    root.walkRules(rule => {
      const selectors = [];
      for (const selector of rule.selectors) {
        if (selector === ':root') selectors.push(scope);
        else if (selector === '[data-theme="light"]') selectors.push(scope+'[data-scheme=light]');
        else if (selector === '.glass-list' || (components.test(selector) && !selector.includes('aria-busy'))) {
          const local = selector.replaceAll('[data-theme=', '[data-scheme=')
            .replace(/(\.glass-segmented__item\[)aria-pressed/g, '$1aria-checked');
          selectors.push(scope + (local.startsWith('[data-scheme=') ? '' : ' ') + local);
        }
      }
      if (selectors.length) rule.selectors = selectors;
      else rule.remove();
    });
  },
};
