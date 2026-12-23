import type { Provider } from '@angular/core';

import { DefaultTranspiler, TRANSLOCO_TRANSPILER, type TranspileParams, getValue } from '@jsverse/transloco';

class SinglePassTranspiler extends DefaultTranspiler {
  override transpile(request: TranspileParams): ReturnType<DefaultTranspiler['transpile']> {
    const { value, params = {}, translation, key } = request;
    if (typeof value !== 'string') {
      return super.transpile(request);
    }
    return value.replace(this.interpolationMatcher, (_match, written: string) => {
      const name = written.trim();
      const given: unknown = getValue(params, name);
      if (given !== undefined && given !== null) {
        return String(given);
      }
      const other: unknown = translation[name];
      return other === undefined ? '' : String(this.transpile({ value: other, params, translation, key }));
    });
  }
}

export const provideSinglePassTranspiler = (): Provider => ({
  provide: TRANSLOCO_TRANSPILER,
  useFactory: () => new SinglePassTranspiler(),
});
