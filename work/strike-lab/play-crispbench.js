log('\n' + (await p.evaluate(async () => (await import('/work/strike-lab/crisp-bench.ts')).bench())))
