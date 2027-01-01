export interface MutationTarget {
  name: string;
  file: string;
  test: string;
  threshold: number;
}

export interface MutationConfig {
  overallThreshold: number;
  targets: MutationTarget[];
}

const config: MutationConfig = {
  overallThreshold: 85,
  targets: [
    {
      name: "protocol/ids",
      file: "packages/protocol/src/ids.ts",
      test: "packages/protocol/test/ids.test.ts",
      threshold: 80,
    },
  ],
};

export default config;
