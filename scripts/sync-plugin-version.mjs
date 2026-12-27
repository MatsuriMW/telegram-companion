import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const read = (name) => JSON.parse(readFileSync(name, "utf8"));
const { version } = read("package.json");
const manifest = read("manifest.json");
const versions = read("versions.json");
assert.match(version, /^\d+\.\d+\.\d+$/);
assert.match(manifest.minAppVersion, /^\d+\.\d+\.\d+$/);
if (Object.hasOwn(versions, version))
    assert.equal(
        versions[version],
        manifest.minAppVersion,
        "Do not overwrite a published host mapping",
    );
manifest.version = version;
versions[version] = manifest.minAppVersion;
writeFileSync("manifest.json", JSON.stringify(manifest, null, "\t"));
writeFileSync("versions.json", JSON.stringify(versions, null, "\t"));
