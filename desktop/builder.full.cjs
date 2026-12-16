// electron-builder config of the full game: the same app as the free one (package.json "build"),
// but into its own folder and under its own file names, so the two installers can't be mixed up.
const base = require('./package.json').build;

module.exports = {
  ...base,
  directories: { ...base.directories, output: 'release-full' },
  nsis: { ...base.nsis, artifactName: 'LegionPixel-Full-Setup-${version}.${ext}' },
  portable: { ...base.portable, artifactName: 'LegionPixel-Full-${version}-portable.${ext}' },
};
