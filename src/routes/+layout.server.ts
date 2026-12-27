import { isSignedIn } from '#lib/server/auth.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = ({ cookies }) => ({ signedIn: isSignedIn(cookies) });
