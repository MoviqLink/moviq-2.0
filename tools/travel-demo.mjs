import { sampleAirportTrip } from '../travel/sample.js';

process.stdout.write(JSON.stringify(sampleAirportTrip(), null, 2) + '\n');
