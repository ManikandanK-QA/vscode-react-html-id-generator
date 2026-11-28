const path = require('path');
const Mocha = require('mocha');
const { globSync } = require('glob');

function run() {
    const mocha = new Mocha({
        ui: 'tdd',
        color: true,
        timeout: 30000,
    });

    const testsRoot = path.resolve(__dirname, '.');
    const files = globSync('**/*.test.js', { cwd: testsRoot });

    for (const file of files) {
        mocha.addFile(path.resolve(testsRoot, file));
    }

    return new Promise((resolve, reject) => {
        try {
            mocha.run(failures => {
                if (failures > 0) {
                    reject(new Error(`${failures} end-to-end test(s) failed.`));
                } else {
                    resolve();
                }
            });
        } catch (error) {
            reject(error);
        }
    });
}

module.exports = { run };
