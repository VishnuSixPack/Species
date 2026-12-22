# Event tracks: setup

## 1. Database (SQL editor)
Run `smartuna_patch_rm_tracks.sql`. It adds `raw_material_catches.track` (jsonb).
The track sits on the event row, so the raw material's existing RLS applies: whoever can see the event can see its track.

## 2. Files (flat site folder)
Copy `track-editor.js`, `raw-material-form.html`, `raw-material-detail.html` and `supply-chain-map.html` into the site folder.
Draw and Import work as soon as steps 1 and 2 are done.

## 3. Global Fishing Watch fetch (optional)
1. Create a free API token: https://globalfishingwatch.org/our-apis/tokens/signup
2. In your project, from the folder that holds `supabase/functions/gfw-track/index.ts`:

```
supabase login
supabase link --project-ref enbdaajcromxmhgcverp
supabase secrets set GFW_TOKEN=<your GFW token>
supabase functions deploy gfw-track --no-verify-jwt
```

`--no-verify-jwt` is needed because the project uses the new publishable keys. The function checks the caller's
SmarTuna sign-in itself and refuses anyone who is not signed in. The GFW token never reaches the browser.

**Licence:** the Global Fishing Watch APIs are free for non-commercial use only, and anything you publish must credit
Global Fishing Watch. The map and the track viewer add that credit automatically. If SmarTuna is used commercially,
check the terms with Global Fishing Watch before switching this on.

## What "Fetch VMS / AIS" returns
Global Fishing Watch does not publish full AIS tracks through its API. The function fetches the vessel's dated
activity for the event's dates (apparent fishing, encounters, port visits, loitering) and joins the positions
in time order. For a full ping-by-ping track, import your VMS provider's export (GPX, KML, GeoJSON or CSV) instead.
