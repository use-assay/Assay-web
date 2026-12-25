# assay-web

A website that shows what [Assay](https://github.com/use-assay/Assay) has recorded on-chain
about Stellar assets, and lets you check that the record is still there.

**Status: pre-alpha, not hosted yet.**

Some asset issuers can freeze a balance you hold, or take it back. Assay checks assets for
those powers and stores the result in a contract on Stellar's test network. Until now you
needed a command line to read it.

## Run it

You need Node 22.18 or newer.

```sh
npm ci
npm run build
npx --yes serve dist
```

## How it works

- `npm run snapshot` asks the live contract about each asset in
  [`core/attested.json`](core/attested.json) and stores the raw answers in
  [`data/snapshot.json`](data/snapshot.json). If any read fails, it writes nothing.
- `npm run build` turns those answers into plain HTML. It uses no network, so a commit always
  builds the same site.
- Each asset page has a button that repeats the read from your browser and says whether the
  contract still returns the same bytes. It needs no wallet.

Nothing here signs or sends a transaction. The pages load no third-party code, and their only
outside request is that button's.

## What it is careful about

- **It never calls an asset safe.** Assay reports what an issuer can do, not whether an asset
  is genuine or worth holding. A test fails if a page uses such a word.
- **It puts age first.** Every record in the current snapshot is more than three months old,
  and the pages say so before anything else.
- **It keeps "no record" apart from "could not read".** If a record has a field or value the
  site does not know, the build stops instead of guessing.

## Limits

- It lists the assets Assay chose. The contract cannot list its own records.
- The contract is on the test network, which can be reset. The assets are on the public
  network.
- The published site reads the registry again once a day. The snapshot in this repository is only
  updated by hand.
- The button confirms that the record has not changed. Whether the record is *right* takes a
  new scan, and each page shows the command for that.

## Development

```sh
npm run check   # types
npm test        # no network
```

Apache-2.0. See [LICENSE](LICENSE).
