import { Directive, inject } from '@angular/core';

import { UiItemRow } from '@joanroucoux/listo-ui/item-row';

@Directive({ selector: 'button[appListStaysChecked]' })
export class ListStaysCheckedDirective {
  constructor() {
    const row = inject(UiItemRow);
    row.checked.subscribe((checked) => {
      if (!checked) {
        row.checked.set(true);
      }
    });
  }
}
