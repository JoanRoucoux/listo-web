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
import { UiChip } from '@joanroucoux/listo-ui/chip';
import { UiEmpty } from '@joanroucoux/listo-ui/empty';
import { UiField } from '@joanroucoux/listo-ui/field';
import { UiIconButton } from '@joanroucoux/listo-ui/icon-button';
import { UiInput } from '@joanroucoux/listo-ui/input';
import { UiListRow } from '@joanroucoux/listo-ui/list-row';
import { UiTag } from '@joanroucoux/listo-ui/tag';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';

import type { Aisle, Article } from '@core/api-client/listoAPI.schemas';
import { aisleName, aisleTone, orderedAisles } from '@core/catalogue/aisle-tones';
import { type ArticleMatch, newArticleName, tidyName } from '@core/catalogue/article-search';
import { formatQuantity } from '@core/catalogue/quantity-format';
import { UsualArticles } from '@core/catalogue/usual-articles';
import { followSession } from '@core/session/follow-session';
import { TabBar } from '@core/tab-bar/tab-bar';

import { HeadingFocus } from '@shared/heading-focus/heading-focus';
import { EDIT } from '@shared/row-actions/row-actions';

import { type ArticleSheetView, ListArticleSheet, type NextQuantity } from '../article-sheet/list-article-sheet';
import { LIST_PATHS, type ListArticlesState } from '../contract/list-paths';
import { ListFeedback } from '../feedback/list-feedback';
import { ListFeedbackStore } from '../feedback/list-feedback-store';
import { SameRowClick } from '../same-row/same-row-click';
import { ListStoresSheet } from '../stores-sheet/list-stores-sheet';
import { ListUnreachable } from '../unreachable/list-unreachable';
import { ListArticlesStore } from './list-articles-store';
import { ListNewArticle, type NewArticle } from './new-article/list-new-article';
import { type ArticleRow, ListArticleRows } from './rows/list-article-rows';

type Confirmation = { tone: AisleTone; aisle: string; label: string };

const FRENCH = new Intl.Collator('fr');

const whole = (article: Article): ArticleMatch => ({ article, before: '', match: article.name, after: '' });

@Component({
  selector: 'app-list-articles-page',
  imports: [
    HeadingFocus,
    ListArticleRows,
    ListArticleSheet,
    ListFeedback,
    ListNewArticle,
    ListStoresSheet,
    ListUnreachable,
    RouterLink,
    SameRowClick,
    TabBar,
    TranslocoPipe,
    UiAisleBand,
    UiButton,
    UiCard,
    UiChip,
    UiEmpty,
    UiField,
    UiIconButton,
    UiInput,
    UiListRow,
    UiTag,
  ],
  providers: [ListArticlesStore, UsualArticles],
  templateUrl: './list-articles-page.html',
  host: {
    class: 'mx-auto block max-w-(--column) pb-(--tabbar-clearance) [--band-top:calc(var(--top-edge)-var(--page-top))]',
  },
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
  protected readonly storeName = this.#store.storeName;
  protected readonly choosing = signal(false);

  protected readonly query = signal('');
  protected readonly creating = signal(false);
  protected readonly confirmation = signal<Confirmation | undefined>(undefined);
  protected readonly sent = linkedSignal<string | undefined, ReadonlyMap<string, number>>({
    source: this.#store.storeId,
    computation: (_, previous) => (previous && !previous.source ? previous.value : new Map()),
  });
  readonly #settledUsual = signal<ReadonlyMap<string, boolean>>(new Map());
  protected readonly next = linkedSignal<string | undefined, ReadonlyMap<string, NextQuantity>>({
    source: this.#store.storeId,
    computation: (_, previous) => (previous && !previous.source ? previous.value : new Map()),
  });
  protected readonly opened = signal<{ row: ArticleRow; view: ArticleSheetView } | undefined>(undefined);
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
          .filter(({ id }) => this.#settledUsual().get(id) ?? !listed.has(id))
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
  protected readonly open = computed<ReadonlySet<Aisle>>(
    () =>
      new Set(
        this.#store.openAisles() ??
          this.bands()
            .slice(0, 1)
            .map(({ aisle }) => aisle),
      ),
  );
  readonly #seen = signal<ReadonlySet<Aisle>>(new Set());
  readonly #rendered = computed(() => new Set([...this.#seen(), ...this.open()]));
  protected readonly shown = computed(
    () =>
      new Map(this.bands().map(({ aisle, matches }) => [aisle, this.#rendered().has(aisle) ? matches : []] as const)),
  );
  protected readonly toTake = computed(() => {
    const listed = new Set(this.items()?.flatMap((item) => (item.takenAt ? [] : [item.articleId])));
    return new Map(
      this.bands().map(({ aisle, matches }) => [
        aisle,
        matches.filter(({ article }) => listed.has(article.id)).length || undefined,
      ]),
    );
  });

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
  }

  protected reload(): void {
    this.#store.reload();
    this.#focus(() => (this.typed() || this.fromList ? this.#field() : this.#heading()));
  }

  protected toggle(row: ArticleRow): void {
    if (row.listed) {
      this.#takeOff(row);
    } else {
      this.#add(row);
    }
  }

  protected create({ aisle, unit, packWord, quantity }: NewArticle): void {
    if (!this.creating()) {
      return;
    }
    const name = this.name();
    const aisleLabel = aisleName(aisle);
    this.#store.add({ article: { name, aisle, unit, ...(packWord && { packWord }) }, quantity });
    this.#announce(name, 'list.add.done', { aisle: aisleLabel });
    this.creating.set(false);
    this.confirmation.set({
      tone: aisleTone(aisle),
      aisle: aisleLabel,
      label: `${name} ${formatQuantity(quantity, unit, packWord)}`,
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

  protected fold(aisle: Aisle, open: boolean): void {
    const next = new Set(this.open());
    this.#seen.update((seen) => new Set([...seen, ...next, aisle]));
    if (open) {
      next.add(aisle);
    } else {
      next.delete(aisle);
    }
    this.#store.keepOpen([...next]);
  }

  protected slid({ row, action }: { row: ArticleRow; action: string }): void {
    this.#row(row.key, 'name')!.focus({ preventScroll: true });
    this.show(row, action === EDIT ? 'edit' : 'delete');
  }

  protected planned({ articleId, unit, quantity }: NextQuantity & { articleId: string }): void {
    this.next.update((next) => new Map(next).set(articleId, { unit, quantity }));
  }

  protected show(row: ArticleRow, view: ArticleSheetView = 'edit'): void {
    const rows = [...this.#element.nativeElement.querySelectorAll<HTMLElement>('[data-row]')];
    const keys = rows.map(({ dataset }) => dataset['row']!);
    const at = keys.indexOf(row.key);
    this.#place = [...keys.slice(at), ...keys.slice(0, at).reverse()];
    this.#settleUsual(row.article);
    this.announced.set('');
    this.opened.set({ row, view });
  }

  protected saved({ id, name, aisle }: Article): void {
    if (aisle !== this.opened()!.row.article.aisle) {
      this.fold(aisle, true);
    }
    this.announced.set(this.#translocoService.translate('list.articles.saved', { name }));
    if (this.typed() && !this.matches().some(({ article }) => article.id === id)) {
      this.type(name);
    }
  }

  protected forgotten({ name }: Article): void {
    this.#feedback.articleForgotten(name);
  }

  protected closeSheet(): void {
    this.opened.set(undefined);
    this.refocus('name');
  }

  protected refocus(part: 'round' | 'name' = 'round'): void {
    afterNextRender(
      () => {
        const { activeElement, body } = this.#element.nativeElement.ownerDocument;
        if (activeElement === body) {
          const row = this.#place.map((key) => this.#row(key, part)).find(Boolean);
          (row ?? (this.typed() ? this.#field() : this.#heading())).focus();
        }
      },
      { injector: this.#injector },
    );
  }

  #add({ key, article }: ArticleRow): void {
    this.#settleUsual(article);
    const wanted = this.next().get(article.id);
    const quantity = wanted?.unit === article.unit ? wanted.quantity : article.usualQuantity;
    this.#store.add({ articleId: article.id, quantity });
    this.sent.update((sent) => new Map(sent).set(article.id, quantity));
    this.#place = [key];
    this.#announce(article.name, 'list.add.added', {
      quantity: formatQuantity(quantity, article.unit, article.packWord),
    });
    if (this.typed()) {
      this.#focus(() => this.#field());
    }
  }

  #takeOff({ key, article, item }: ArticleRow): void {
    this.#settleUsual(article);
    const removal = this.#store.takeOff(item!);
    this.#place = [key];
    this.#feedback.itemTakenOff(removal, article.usualQuantity);
    this.#announce(article.name, 'list.articles.takenOff');
  }

  #announce(name: string, key: string, params: object = {}): void {
    this.announced.set(`${name}. ${this.#translocoService.translate(key, params)}`);
  }

  #field(): HTMLElement {
    return this.#element.nativeElement.querySelector('input')!;
  }

  #heading(): HTMLElement {
    return this.#element.nativeElement.querySelector('h1')!;
  }

  #row(key: string, part: 'round' | 'name'): HTMLElement | null {
    const button = part === 'round' ? 'button[aria-pressed]' : 'button:not([aria-pressed])';
    const row = this.#element.nativeElement.querySelector<HTMLElement>(`[data-row="${key}"]`);
    return row?.closest('[inert]') ? null : (row?.querySelector<HTMLElement>(button) ?? null);
  }

  #settleUsual({ id }: Article): void {
    const shown = this.usual().some(({ article }) => article.id === id);
    this.#settledUsual.update((settled) => (settled.has(id) ? settled : new Map(settled).set(id, shown)));
  }

  #focus(target: () => HTMLElement): void {
    afterNextRender(() => target().focus(), { injector: this.#injector });
  }
}
