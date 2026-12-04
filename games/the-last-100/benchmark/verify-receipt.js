#!/usr/bin/env node
'use strict';

// Offline verification only: never load keys from a receipt or a network source.
const fs = require('node:fs');
const { verifyBenchmarkReceipt } = require('./receipt');

function main(args) {
  if (args.length !== 4 || args[0] !== '--receipt' || args[2] !== '--public-key' || !args[1] || !args[3]) {
    process.stderr.write('Usage: node verify-receipt.js --receipt RECEIPT.json --public-key TRUSTED_PUBLIC_KEY.pem\n');
    return 2;
  }
  try {
    const envelope = JSON.parse(fs.readFileSync(args[1], 'utf8'));
    const trustedKey = fs.readFileSync(args[3]);
    const verified = verifyBenchmarkReceipt(envelope, trustedKey);
    process.stdout.write(JSON.stringify({
      bunkerId: verified.bunkerId,
      ruleVersion: verified.ruleVersion,
      survivalTicks: verified.result.survivalTicks,
      checkpointHash: verified.checkpointHash,
      finalStateHash: verified.result.finalStateHash,
      kernelSaveSha256: verified.kernelSaveSha256,
      jobId: verified.jobId,
    }) + '\n');
    return 0;
  } catch (_error) {
    process.stderr.write('Receipt verification failed.\n');
    return 1;
  }
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { main };
