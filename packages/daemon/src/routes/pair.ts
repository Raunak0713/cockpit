// Pairing a phone. The phone has no token yet, so its request is the only one without a login.
import { isPairExchangeRequest, isRecord, type PairExchangeResponse } from "@cockpit/protocol";
import { LOCAL_DEVICE_ID } from "../auth.ts";
import { readJson } from "../body.ts";
import { CockpitError } from "../errors.ts";
import type { NewPairing, PairingState, Pairings } from "../pairing.ts";
import type { Device } from "../store.ts";
import type { Route, Services } from "./route.ts";

export const EXCHANGE_PATH = "/v1/pair/exchange";

/** Answers once the person at the Mac has said yes or no. */
export async function exchange(
  { store, name, version }: Services,
  pairings: Pairings,
  request: Request,
): Promise<PairExchangeResponse> {
  const body = await readJson(request);
  if (!isPairExchangeRequest(body)) {
    throw new CockpitError("bad_request", "That is not a valid pairing request.");
  }
  const { token, ...device } = await pairings.exchange(body, body.deviceName, request.signal);
  return { deviceToken: token, device, daemon: { id: store.daemonId, name, version } };
}

/** A phone that is paired must not be able to let in others. */
function checkLocal(device: Device): void {
  if (device.id !== LOCAL_DEVICE_ID) {
    throw new CockpitError("forbidden", "Phones can only be paired from the Mac.");
  }
}

/** For the command line tool, which shows the code and asks the person. */
export const pairRoutes: Route[] = [
  {
    method: "POST",
    path: "/v1/pairings",
    handle: ({ device, pairings }): NewPairing => {
      checkLocal(device);
      return pairings.create();
    },
  },
  {
    method: "GET",
    path: "/v1/pairings/:id",
    handle: ({ device, pairings, id }): PairingState => {
      checkLocal(device);
      const state = pairings.state(id);
      if (!state) throw new CockpitError("not_found", "A newer code has taken its place.");
      return state;
    },
  },
  {
    method: "POST",
    path: "/v1/pairings/:id/answer",
    handle: ({ device, pairings, id, body }): void => {
      checkLocal(device);
      if (!isRecord(body) || typeof body.yes !== "boolean") {
        throw new CockpitError("bad_request", "That is not a valid answer.");
      }
      pairings.answer(id, body.yes);
    },
  },
];
