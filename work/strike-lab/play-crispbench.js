log(
  '\n' +
    (await p.evaluate(async () =>
      (await import('/work/strike-lab/crisp-cost.ts')).cost(
        '/work/strike-lab/crisp/drone-medium-100-before.png',
      ),
    )),
)
