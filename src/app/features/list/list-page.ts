import { Component } from '@angular/core';

import { TranslocoPipe } from '@jsverse/transloco';

@Component({
  selector: 'app-list-page',
  imports: [TranslocoPipe],
  templateUrl: './list-page.html',
})
export class ListPage {}
