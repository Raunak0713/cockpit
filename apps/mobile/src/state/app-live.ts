import { createApi } from "../net/api.ts";
import { keychain } from "../net/keychain.ts";
import { openLine } from "../net/open-line.ts";
import { Live } from "./live.ts";

/** The one connection of this app. */
export const live = new Live({
  vault: keychain,
  api: (login) => createApi(login),
  openLine: (login) => openLine(login),
});
