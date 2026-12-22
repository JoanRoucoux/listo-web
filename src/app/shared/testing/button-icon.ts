import type { ComponentFixture } from '@angular/core/testing';
import { By } from '@angular/platform-browser';

import { UiIcon } from '@joanroucoux/listo-ui/icon';
import { screen } from '@testing-library/angular';

export const iconOfButton = async (fixture: ComponentFixture<unknown>, name: string): Promise<string> => {
  const button = await screen.findByRole('button', { name });
  const icon = fixture.debugElement
    .queryAll(By.directive(UiIcon))
    .find(({ nativeElement }) => button.contains(nativeElement as Node));

  return (icon!.componentInstance as UiIcon).name();
};
