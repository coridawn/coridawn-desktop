module.exports = {
  hooks: {
    readPackage(pkg, context) {
      // Allow esbuild build scripts by removing them
      if (pkg.name === 'esbuild') {
        const { scripts, ...rest } = pkg;
        return rest;
      }
      return pkg;
    },
  },
};
