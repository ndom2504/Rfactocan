import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  googleMapsDirUrl,
  navigateCopy,
  navigatePhase,
  parseOrigin,
  pickRouteStops,
} from "./booking-navigate";

describe("driver navigate phase", () => {
  it("sends the driver to pickup after payment", () => {
    assert.equal(navigatePhase("ACCEPTED"), "pickup");
    assert.equal(navigatePhase("HANDED_OVER"), "dropoff");
    assert.equal(navigatePhase("IN_TRANSIT"), "dropoff");
    assert.equal(navigatePhase("DELIVERED"), null);
    assert.equal(navigatePhase("AWAITING_PAYMENT"), null);
  });

  it("uses pickup then delivery copy", () => {
    const pickup = navigateCopy({
      phase: "pickup",
      status: "ACCEPTED",
      destination: "12 rue Talbot, Québec",
    });
    assert.equal(pickup.confirmStatus, "HANDED_OVER");
    assert.match(pickup.instruction, /Récupérer/);
    const go = navigateCopy({
      phase: "dropoff",
      status: "HANDED_OVER",
      destination: "Destinataire",
    });
    assert.equal(go.confirmStatus, "IN_TRANSIT");
    const deliver = navigateCopy({
      phase: "dropoff",
      status: "IN_TRANSIT",
      destination: "Destinataire",
    });
    assert.equal(deliver.confirmStatus, "DELIVERED");
  });

  it("reads encoded parcel route notes", () => {
    const notes = [
      "[[RFACTO_ROUTE]]",
      "fromAddress=12 rue Talbot, Québec",
      "fromCity=Québec",
      "fromCountry=CA",
      "fromLng=-71.208",
      "fromLat=46.813",
      "toAddress=88 Grande Allée, Québec",
      "toCity=Québec",
      "toCountry=CA",
      "toLng=-71.224",
      "toLat=46.803",
      "[[RFACTO_ROUTE]]",
    ].join("\n");
    const stops = pickRouteStops({
      requestNotes: notes,
      fromCity: "Québec",
      fromCountry: "CA",
      toCity: "Québec",
      toCountry: "CA",
    });
    assert.equal(stops.pickup?.address, "12 rue Talbot, Québec");
    assert.equal(stops.dropoff?.address, "88 Grande Allée, Québec");
  });

  it("builds a Google Maps driving URL from GPS", () => {
    const url = googleMapsDirUrl({
      origin: { lat: 46.81, lng: -71.21 },
      dest: { lat: 46.83, lng: -71.25 },
    });
    assert.match(url, /google\.com\/maps\/dir/);
    assert.match(url, /origin=46\.81/);
    assert.match(url, /destination=46\.83/);
  });

  it("rejects bogus GPS", () => {
    assert.equal(parseOrigin("0", "0"), null);
    assert.equal(parseOrigin("abc", "1"), null);
    assert.deepEqual(parseOrigin("-71.2", "46.8"), { lng: -71.2, lat: 46.8 });
  });
});
