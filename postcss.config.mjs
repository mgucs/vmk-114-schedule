import tailwind from '@tailwindcss/postcss';
import liquid from './scripts/liquid-css.mjs';

export default {plugins: [liquid, tailwind()]};
