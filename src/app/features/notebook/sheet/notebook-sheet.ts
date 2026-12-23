import { Component, input, output } from '@angular/core';

import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiSheet, UiSheetActions } from '@joanroucoux/listo-ui/sheet';
import { UiStickerBadge } from '@joanroucoux/listo-ui/sticker-badge';
import { TranslocoPipe } from '@jsverse/transloco';

import type { StickerLook } from '@core/notebook/stickers';

export type SheetSticker = StickerLook & {
  earned: boolean;
  name: string;
  title: string;
  rule: string;
  when: string;
};

@Component({
  selector: 'app-notebook-sheet',
  imports: [TranslocoPipe, UiButton, UiSheet, UiSheetActions, UiStickerBadge],
  templateUrl: './notebook-sheet.html',
  host: { class: 'contents' },
})
export class NotebookSheet {
  readonly sticker = input.required<SheetSticker>();

  readonly closed = output<void>();
}
