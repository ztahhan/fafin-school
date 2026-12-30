import { GoogleProvider } from './google.provider';
import { MeetingProvider, Provider } from './types';
import { ZoomProvider } from './zoom.provider';

export * from './types';
export { redirectUri } from './http';

/** المنصات المتاحة. إضافة منصة: صنفها هنا، واسمها في النوع Provider */
const REGISTRY: Record<Provider, MeetingProvider> = { GOOGLE: new GoogleProvider(), ZOOM: new ZoomProvider() };
export const PROVIDERS = Object.keys(REGISTRY) as Provider[];
export const PROVIDER_NAMES = Object.fromEntries(PROVIDERS.map((p) => [p, REGISTRY[p].name])) as Record<Provider, string>;
export const provider = (p: string) => REGISTRY[p as Provider];
export const isProvider = (p: string | null | undefined): p is Provider => PROVIDERS.includes(p as Provider);
export const configured = (p: Provider) => REGISTRY[p].configured;
