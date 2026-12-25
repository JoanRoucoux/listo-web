import { Location } from '@angular/common';
import {
  Component,
  DestroyRef,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { UiAisleBand } from '@joanroucoux/listo-ui/aisle-band';
import type { Aisle as AisleTone } from '@joanroucoux/listo-ui/aisle-tag';
import { UiButton } from '@joanroucoux/listo-ui/button';
import { UiCard } from '@joanroucoux/listo-ui/card';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Article, ListItem } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { type ArticleMatch, newArticleName, tidyName } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';
import { followSession } from '@core/session/follow-session';
import { TabBar } from '@core/tab-bar/tab-bar';

import { Fold } from '@shared/fold/fold';
import { HeadingFocus } from '@shared/heading-focus/heading-focus';

import { ListArticleDialog } from '../article-dialog/list-article-dialog';
import { LIST_PATHS, type ListArticlesState } from '../contract/list-paths';
import { ListEditDialog } from '../edit-dialog/list-edit-dialog';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore, type Removal } from '../feedback/list-feedback-store';
import { SameRowClick } from '../same-row/same-row-click';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListArticlesStore } from './list-articles-store';
import { ListNewArticle, type NewArticle } from './new-article/list-new-article';
import { type Addition, ListArticleRows, MOST, listedQuantity } from './rows/list-article-rows';

type Confirmation = { tone: AisleTone; aisle: string; label: string };

const FRENCH = new Intl.Collator('fr');

const whole = (article: Article): ArticleMatch => ({ article, before: '', match: article.name, after: '' });

@Component({
  selector: 'app-list-articles-page',
  imports: [
    Fold,
    HeadingFocus,
    ListArticleDialog,
    ListArticleRows,
    ListEditDialog,
    ListFeedback,
    ListNewArticle,
    ListUnreachable,
    RouterLink,
    SameRowClick,
    TabBar,
    TranslocoPipe,
    UiAisleBand,
    UiButton,
    UiCard,
    UiEmpty,
    UiField,
    UiInput,
    UiListRow,
    UiTag,
  ],
  providers: [ListArticlesStore],
  templateUrl: './list-articles-page.html',
  host: { class: 'mx-auto block max-w-(--column) pb-(--tabbar-clearance)' },
})
export class ListArticlesPage {
  #store = inject(ListArticlesStore);
  #feedback = inject(ListFeedbackStore);
  #translocoService = inject(TranslocoService);
  #element = inject<ElementRef<HTMLElement>>(ElementRef);
  #injector = inject(Injector);

  protected readonly listPath = LIST_PATHS.home;
  protected readonly fromList = !!(inject(Location).getState() as Partial<ListArticlesState> | null)?.fromList;
  protected readonly loaded = this.#store.loaded;
  protected readonly failed = this.#store.failed;
  protected readonly items = this.#store.items;
  protected readonly aisleOrder = this.#store.aisleOrder;

  protected readonly query = signal('');
  protected readonly creating = signal(false);
  protected readonly confirmation = signal<Confirmation | undefined>(undefined);
  protected readonly openKey = signal<string | undefined>(undefined);
  protected readonly sent = linkedSignal<string | undefined, ReadonlyMap<string, number>>({
    source: this.#store.storeId,
    computation: (_, previous) => (previous && !previous.source ? previous.value : new Map()),
  });
  readonly #keptUsual = signal<ReadonlySet<string>>(new Set());
  protected readonly editing = signal<ListItem | undefined>(undefined);
  protected readonly correcting = signal<Article | undefined>(undefined);
  protected readonly announced = signal('');

  protected readonly typed = computed(() => this.query().trim());
  protected readonly name = computed(() => tidyName(this.query()));
  protected readonly matches = computed(() => this.#store.search(this.query()));
  protected readonly newName = computed(() => newArticleName(this.#store.articles(), this.query()));

  protected readonly usual = computed(() => {
    const items = this.items();
    const listed = new Set(items?.map(({ articleId }) => articleId));
    return items
      ? this.#store
          .usual()
          .filter(({ id }) => this.#keptUsual().has(id) || !listed.has(id))
          .map(whole)
      : [];
  });

  readonly #sorted = computed(() =>
    [...this.#store.articles()].sort((left, right) => FRENCH.compare(left.name, right.name)),
  );
  protected readonly bands = computed(() =>
    orderedAisles(this.aisleOrder())
      .map((aisle) => ({
        aisle,
        tone: aisleTone(aisle),
        name: aisleName(aisle),
        matches: this.#sorted()
          .filter((article) => article.aisle === aisle)
          .map(whole),
      }))
      .filter(({ matches }) => matches.length),
  );

  #place: string[] = [];

  constructor() {
    followSession();
    this.#feedback.dismissRemoved();
    this.#store.reload();
    this.#focus(() => (this.fromList ? this.#field() : this.#heading()));
    inject(DestroyRef).onDestroy(() => this.#feedback.dismissForgotten());
  }

  protected typeFrom(event: Event): void {
    this.type((event.target as HTMLInputElement).value);
  }

  protected type(query: string): void {
    this.query.set(query);
    this.creating.set(false);
    this.confirmation.set(undefined);
    this.openKey.set(undefined);
  }

  protected reload(): void {
    this.#store.reload();
    this.#focus(() => (this.typed() || this.fromList ? this.#field() : this.#heading()));
  }

  protected add({ key, article, quantity, listed }: Addition): void {
    if (listedQuantity(this.items(), this.sent(), article.id) !== listed) {
      return;
    }
    if (this.usual().some((usual) => usual.article.id === article.id)) {
      this.#keptUsual.update((kept) => new Set(kept).add(article.id));
    }
    this.#store.add({ articleId: article.id, quantity });
    this.sent.update((sent) => new Map(sent).set(article.id, Math.min(MOST, (listed ?? 0) + quantity)));
    this.#place = [key];
    this.openKey.set(undefined);
    this.#announce(article.name, 'list.add.added', {
      quantity: formatQuantity(quantity, article.unit, article.packWord),
    });
    this.#focus(() => (this.typed() ? this.#field() : this.#row(key)!));
  }

  protected create({ aisle, unit, quantity }: NewArticle): void {
    if (!this.creating()) {
      return;
    }
    const name = this.name();
    const aisleLabel = aisleName(aisle);
    this.#store.add({ article: { name, aisle, unit }, quantity });
    this.#announce(name, 'list.add.done', { aisle: aisleLabel });
    this.creating.set(false);
    this.confirmation.set({
      tone: aisleTone(aisle),
      aisle: aisleLabel,
      label: `${name} ${formatQuantity(quantity, unit)}`,
    });
  }

  protected again(): void {
    this.type('');
    this.#focus(() => this.#field());
  }

  protected backToSuggestions(): void {
    this.creating.set(false);
    this.#focus(() => this.#field());
  }

  protected removed(removal: Removal): void {
    this.#feedback.itemRemoved(removal);
  }

  protected closeSheet(): void {
    this.editing.set(undefined);
    this.#place = [this.openKey()!];
    this.refocus();
  }

  protected correct(article: Article): void {
    const rows = [...this.#element.nativeElement.querySelectorAll<HTMLElement>('[data-article]')];
    const keys = rows.map(({ dataset }) => dataset['article']!);
    const at = keys.indexOf(this.openKey()!);
    this.#place = [...keys.slice(at), ...keys.slice(0, at).reverse()];
    this.announced.set('');
    this.correcting.set(article);
  }

  protected corrected({ id, name }: Article): void {
    this.announced.set(this.#translocoService.translate('list.articles.saved', { name }));
    if (this.typed() && !this.matches().some(({ article }) => article.id === id)) {
      this.type(name);
    }
  }

  protected forgotten({ name }: Article): void {
    this.openKey.set(undefined);
    this.#feedback.articleForgotten(name);
  }

  protected closeCorrection(): void {
    this.correcting.set(undefined);
    this.refocus();
  }

  protected refocus(): void {
    afterNextRender(
      () => {
        const { activeElement, body } = this.#element.nativeElement.ownerDocument;
        if (activeElement === body) {
          const row = this.#place.map((key) => this.#row(key)).find(Boolean);
          (row ?? (this.typed() ? this.#field() : this.#heading())).focus();
        }
      },
      { injector: this.#injector },
    );
  }

  #announce(name: string, key: string, params: object): void {
    this.announced.set(`${name}. ${this.#translocoService.translate(key, params)}`);
  }

  #field(): HTMLElement {
    return this.#element.nativeElement.querySelector('input')!;
  }

  #heading(): HTMLElement {
    return this.#element.nativeElement.querySelector('h1')!;
  }

  #row(key: string): HTMLElement | null {
    return this.#element.nativeElement.querySelector<HTMLElement>(`[data-article="${key}"]`);
  }

  #focus(target: () => HTMLElement): void {
    afterNextRender(() => target().focus(), { injector: this.#injector });
  }
}
