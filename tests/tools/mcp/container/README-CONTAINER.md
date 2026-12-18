# cadcraft serve in a container

The model tools over HTTP, on your own machine or server. Nothing is published to an image registry: you build the image.

    npm pack @getcadcraft/mcp && tar xzf getcadcraft-mcp-*.tgz        # or use a package folder you already have
    cd package
    docker build -f Containerfile -t cadcraft-serve .                  # podman build works the same
    docker run --rm -p 127.0.0.1:8787:8787 -v "$PWD/models:/data" cadcraft-serve

The log shows the token. Give your own instead (16 characters or more) with `-e CADCRAFT_SERVE_TOKEN=…`.

    curl -H "Authorization: Bearer $TOKEN" http://127.0.0.1:8787/health

To allow more than reading, add the permissions after the image name (this replaces the default command, so name the token
option again): `cadcraft-serve --print-token --allow read,edit,save`. Saving into `/data` needs the folder to be writable by
user 1000.

The server speaks plain HTTP. The `-p 127.0.0.1:…` above keeps it on your own computer; to reach it from others, put a proxy
with TLS in front of it.
