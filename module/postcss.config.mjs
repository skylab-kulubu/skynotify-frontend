// For the module's stylesheet and the test panel's. It also keeps the Next.js app's PostCSS file, one folder up, out of this build.
import tailwindcss from '@tailwindcss/postcss';
import { ownStyles } from './scripts/own-styles.ts';

export default { plugins: [tailwindcss(), ownStyles()] };
