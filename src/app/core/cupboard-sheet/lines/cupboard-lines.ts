import { Component, input, output } from '@angular/core';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiTag } from '@joanroucoux/listo-ui/tag';

import type { groupByAisle } from '@core/recipes/ingredient-groups';
import type { CupboardLine } from '@core/shopping-list/cupboard';

import { CupboardRow, type CupboardRowView } from '../row/cupboard-row';

export type SheetRow = CupboardRowView & { articleId: string; line: CupboardLine };

export type SheetBands = ReturnType<typeof groupByAisle<SheetRow & { aisle: CupboardLine['aisle']; from: string }>>;

@Component({
  selector: 'app-cupboard-lines',
  imports: [CupboardRow, UiAisleBand, UiCard, UiTag],
  templateUrl: './cupboard-lines.html',
  host: { class: 'contents' },
})
export class CupboardLines {
  readonly rows = input.required<readonly SheetRow[]>();
  readonly groups = input<SheetBands>();
  readonly chips = input.required<readonly string[]>();
  readonly chipsLabel = input<string>();
  readonly editing = input<string>();
  readonly most = input.required<number>();

  readonly toggled = output<{ articleId: string; ticked: boolean }>();
  readonly edited = output<string>();
  readonly changed = output<{ line: CupboardLine; quantity: number }>();
}
