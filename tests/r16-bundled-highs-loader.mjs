import { registerHooks } from 'node:module';
registerHooks({resolve(specifier, context, nextResolve) {
  if (specifier === 'highs') return {url:new URL('../dist-candidate/modulos/cuaderno-integrado/ui/highs.mjs',import.meta.url).href,shortCircuit:true};
  return nextResolve(specifier,context);
}});
