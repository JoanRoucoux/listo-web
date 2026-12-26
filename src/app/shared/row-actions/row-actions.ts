import type { SwipeAction } from '@joanroucoux/listo-ui/swipe-row';

export const EDIT = 'edit';
export const REMOVE = 'remove';

export const editAction = (label: string): SwipeAction => ({ id: EDIT, label, icon: 'pencil' });

export const removeAction = (label: string): SwipeAction => ({ id: REMOVE, label, icon: 'trash', tone: 'danger' });
