# TinyCrafter model files (`.tcmodel.json`)

A model file describes a house layout. TinyCrafter generates everything else from it: plans, elevations, framing, materials, power sizing, the build guide and the 3D walkthrough.

**To import one:** click **Import model…** at the top of the Models list (or drag the file onto the list). Custom models are saved on the server, show a **custom** badge, and can be exported or deleted from their card.

**To make one from a design:** adjust any model, then in **Design options → Model file** click **Save as new model…** or **Export model file**.

## Units and directions

- All sizes are in **feet** (decimals are fine: 7.75 = 7'9").
- The `layout` runs from the **rear** of the house to the **front** (the hitch end on a trailer, or the porch end).
- The **left (L) side** is the door side. The kitchen counter runs along the **right** wall.

## Fields

| Field | Required | Meaning |
|---|---|---|
| `name` | yes | Shown in the model list. |
| `id` | no | Lowercase slug. Made from the name if missing. |
| `archetype`, `description`, `source` | no | Text shown on the Overview tab. `source` is a link for your own notes. |
| `sleeps` | no | Number of people. |
| `roof` | yes | `"gable"`, `"shed"` or `"aframe"`. |
| `pitch` | yes | Roof rise per 12" of run (8 = 8/12). |
| `pitchByFoundation` | no | `{ "trailer": 10, "foundation": 6 }` to use a different pitch for each foundation type. |
| `dims.trailer` / `dims.foundation` | at least one | `{ "length", "width", "wallHeight" }`. If one is missing it's derived (trailer = 8 ft wide). |
| `defaultFoundation` | no | `"trailer"` or `"foundation"`. |
| `porch` | no | Porch depth at the front, 0–8 ft (part of `length`). |
| `glazing` | no | `"high"` for oversized windows. |
| `dormers` | no | `true` adds shed dormers to the first loft (gable roofs only). |
| `eave` | no | `{ "trailer": 0.25, "foundation": 1 }` overhangs. |
| `layout` | yes | List of rooms, rear → front (see below). |
| `lofts` | no | Up to two: `{ "name", "len", "end": "rear" or "front", "bunks": true }`. |
| `door` | no | `{ "segment": 3 }` (side door in room #3, counting from 0), `{ "porch": true }` (front door off the porch), `{ "end": "front" }`, or `{ "end": "front", "style": "sliding" }` for a sliding glass front door. |

### Layout rooms

```json
{ "type": "bedroom", "len": 10, "bed": "king",
  "split": [ { "type": "bedroom", "frac": 0.75 }, { "type": "closet", "frac": 0.25, "label": "His & hers closets" } ] }
```

- `type`: `living`, `kitchen`, `bath`, `bedroom`, `gooseneck`, `laundry`, `closet` or `pantry`.
- `len`: length along the house in feet. **Exactly one** room must use `"len": "flex"`, which absorbs whatever length is left.
- `bed` (bedrooms): `"queen"`, `"king"` or `"full"`.
- `split` (optional): divides the room across the width, from the left wall to the right wall. The fractions must add up to 1. Splits only apply when the house is at least 11 ft wide; narrower houses use the first room type at full width.
- `label` (optional): custom room name, for example "Hall pantry".
- `gooseneck` must be the last (front) room. It becomes a raised bedroom over a gooseneck hitch.

Windows are placed automatically by room type. They're kept clear of partitions, stairs, loft decks, closets and the roof line.

## Making a model from a website or floor plan

TinyCrafter can't read pictures by itself. The quickest route is to give Claude the link, a photo of the floor plan or a sketch, and ask for a `.tcmodel.json` for TinyCrafter. You can also start from `examples/template.tcmodel.json` and fill in the room lengths from the plan. When you import, any problem is listed with the field that caused it.
