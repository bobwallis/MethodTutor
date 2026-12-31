 # Method Tutor

## Project Goals

Remember JBlueline? Like writing methods out on paper but faster, on your phone, and using mid-2000s technology. This is like that but using mid-2010s technology. I originally wrote it for [my Android app](https://play.google.com/store/apps/details?id=uk.me.rsw.bl), and it's now linked from [my website](https://rsw.me.uk/blueline/) as well.

## Output

Once built the tutor can be found at `./web/index.html`, the other files in the folder are also required.

The results are published online at [bobwallis.github.io/MethodTutor/](https://bobwallis.github.io/MethodTutor/).

## Using

JavaScript must be enabled to use Method Tutor. If it is disabled, the app is hidden behind a message explaining how to enable it.

Going to the site will, by default, drop you onto the part where you search for methods. Type the name into the "Method Name" box and click on the search results to populate the stage, place notation and calls.

<img src="screenshots/search.png" alt="Search for a method" width="557" height="686">

Clicking through to the next bit will let you choose which bell to steer, whether to ring a touch, and some other basic options. And clicking "Go" will then launch the tutor.

<img src="screenshots/options.png" alt="Choose options" width="557" height="762">

Use the arrow keys on your keyboard, or tap the left/right/bottom side of the screen, to steer through the blue line.

<img src="screenshots/tutor.png" alt="Tutor view" width="557" height="686">

Dark mode follows your system setting until you use the sun/moon toggle in the header or the dark mode switch in options. Your choice is then remembered across visits and takes precedence over later system changes.

Reduced motion follows your system accessibility setting. Each time practice starts, the tutor checks this preference: when enabled, row movement and scrolling are instant and hints appear without fading. Hint timing, controls, and scoring are unchanged. When using `RingingPractice` directly, pass `reducedMotion: true` to enable this behaviour; the library defaults to normal animation.

The locally bundled UI icons are [Google Material Symbols](https://github.com/google/material-design-icons), licensed under Apache 2.0. [src/img/LICENSE](src/img/LICENSE) lists the covered icons and contains the full license.

If you want to then you can link directly to a particular method by doing [something like this](https://bobwallis.github.io/MethodTutor/#title=Stedman%20Triples&notation=3.1.7.3.1.3%2C1&stage=7&ruleoffs={"from"%3A-3%2C"every"%3A6}). If you do so then I would recommend opening up in a window of size 500 by 650 or so. If you install as a web app then in some browsers you can collapse the titlebar to give the illusion you are running a native application.

Method links also accept URL-encoded JSON in `calls`, for example:

```json
{"Bob":{"symbol":"-","notation":"14","from":0,"every":24,"cover":1},"Single":{"symbol":"s","notation":"1234","from":0,"every":24,"cover":1}}
```

[Open Cambridge Surprise Minor with these calls](https://bobwallis.github.io/MethodTutor/#title=Cambridge%20Surprise%20Minor&notation=x36x14x12x36x14x56%2C12&stage=6&ruleoffs=%7B%22every%22%3A24%2C%22from%22%3A0%7D&calls=%7B%22Bob%22%3A%7B%22symbol%22%3A%22-%22%2C%22notation%22%3A%2214%22%2C%22from%22%3A0%2C%22every%22%3A24%2C%22cover%22%3A1%7D%2C%22Single%22%3A%7B%22symbol%22%3A%22s%22%2C%22notation%22%3A%221234%22%2C%22from%22%3A0%2C%22every%22%3A24%2C%22cover%22%3A1%7D%7D).

## Development

I use Visual Studio Code to develop in. The build tools currently require Node.js 22.22.0 or later and NPM.

Source code for the various parts of the project are in the `/src` folder. Edit files, and then run `npm run build` to build and deposit distributable versions into the `/web` folder. To watch for changes and automatically rebuild files, run `npm run watch`.

To test the code, run `npm start` which will build, watch for changes, and launch a web server that you can open at <http://localhost:8080>. If you are using Visual Studio Code you can use the 'Run & Debug' functionality.

The dev container uses Node.js 26 on Debian Trixie and configures system Chromium to run without its sandbox for local browser checks.

### Updating dependencies

Run `npm outdated` to check for newer dependency releases.

To update the project's dependencies within their declared version ranges, run `npm update --save-dev`.

To update a dependency to the latest release, run `npm install --save-dev <package>@latest`. Review major-version release notes and compatibility before changing version ranges, especially Node.js engine requirements and options used by the build scripts.

The dev container configured under `./.devcontainer` should be upgraded to the latest LTS versions of Debian and Node as part of a major-version review. To refresh container features within their existing major version, delete `.devcontainer/devcontainer-lock.json` and rebuild the container.

Use `npm audit` to check for known vulnerabilities. `npm audit fix` can apply available non-breaking fixes; review its changes and rerun the audit. Avoid `--force` unless breaking upgrades have been reviewed.
