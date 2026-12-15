import { Config } from '@remotion/cli/config';

Config.setVideoImageFormat('png');
Config.setOverwriteOutput(true);
Config.setEntryPoint('src/index.ts');
// WebGL on Windows renders through ANGLE (the GPU); the default swiftshader is the CPU and far too slow.
Config.setChromiumOpenGlRenderer('angle');
Config.setConcurrency(2);
