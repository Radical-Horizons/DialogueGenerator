import type { Locator, Page } from '@playwright/test'

/** Toast affiché, dans la scène ou hors d'elle. Un `getByText` nu trouve aussi sa copie lue par le lecteur d'écran (`Announcer`). */
export function toastText(page: Page, text: string | RegExp): Locator {
  return page.getByTestId('scene-toast').or(page.getByTestId('toasts')).getByText(text)
}
