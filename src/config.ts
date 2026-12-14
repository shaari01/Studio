// Build flavour: the light "Sketch" app or the professional "Studio" app (vite --mode studio).
export const STUDIO = import.meta.env.MODE === 'studio';
export const DB_NAME = STUDIO ? 'studio' : 'atelier';
export const PREF = STUDIO ? 's.' : 'p.';
