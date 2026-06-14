# Bruno Collection

This folder is the Bruno API collection for the schedule task service.

## How to open

1. Open Bruno.
2. Choose `Open Collection Folder`.
3. Select this folder: `outputs/bruno-collection`.

Bruno should load the collection from `opencollection.yml` and the YAML request files.

## Base URL

The collection defaults to `http://localhost:3000`.

If you run the API on a different port, edit the `baseUrl` collection variable in `opencollection.yml`.

## Follow-up requests

The `Create Schedule` and `Push External Task` requests save the returned `id` into `{{scheduleId}}` automatically.

Run one of those first, then use `Get Schedule Detail` and `Cancel Schedule`.
