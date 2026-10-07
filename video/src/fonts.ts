import { loadFont as loadDisplay } from '@remotion/google-fonts/BricolageGrotesque';
import { loadFont as loadSans } from '@remotion/google-fonts/DMSans';

export const displayFont = loadDisplay('normal', {
  weights: ['800'],
  subsets: ['latin'],
}).fontFamily;
export const sansFont = loadSans('normal', {
  weights: ['500', '700'],
  subsets: ['latin'],
}).fontFamily;
