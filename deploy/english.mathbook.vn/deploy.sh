#!/usr/bin/env bash
set -euo pipefail

root=/opt/ilw-english
service=ilw-english.service
settings=/etc/ilw-english/classroom.env
bundle=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
dotnet=/usr/bin/dotnet
local_url=http://127.0.0.1:5078

if [[ ${EUID} != 0 || ! -r "$settings" || ! -x "$dotnet" ]]; then
    echo "Run with sudo after configuring $settings and installing ASP.NET Core Runtime 10 at $dotnet." >&2
    exit 1
fi

maintenance() {
    systemd-run --quiet --wait --pipe --collect --property="EnvironmentFile=$settings" \
        "$dotnet" "$bundle/app/ILW.Api.dll" "$@"
}

activate() {
    local next="$root/.current.$$"
    ln -s -- "$1" "$next"
    mv -Tf -- "$next" "$root/current"
}

case "${1:-}" in
    migrate)
        maintenance migrate-db
        ;;
    create-admin)
        [[ $# == 2 ]] || { echo 'Usage: deploy.sh create-admin USERNAME' >&2; exit 2; }
        read -rsp 'Admin password: ' password
        printf '\n'
        printf '%s\n' "$password" | maintenance create-admin "$2"
        ;;
    deploy)
        install -d -m 0755 "$root/releases"
        exec 9>"$root/deploy.lock"
        flock 9
        previous=$(readlink "$root/current" || true)
        release=$(mktemp -d "$root/releases/release.XXXXXXXX")
        chmod 0755 "$release"
        cp -a -- "$bundle/app/." "$release/"
        activate "$release"
        if systemctl restart "$service"; then
            for attempt in {1..30}; do
                if systemctl is-active --quiet "$service" &&
                   curl -fsS --max-time 3 "$local_url/health/ready" >/dev/null &&
                   curl -fsS --max-time 3 -H 'X-Forwarded-Proto: https' "$local_url/admin" >/dev/null; then
                    printf 'Active release: %s\n' "$release"
                    exit 0
                fi
                sleep 1
            done
        fi
        echo 'The new release failed its health checks. Rolling back application files.' >&2
        if [[ -n "$previous" ]]; then
            activate "$previous"
            systemctl restart "$service"
        else
            systemctl stop "$service"
            unlink "$root/current"
        fi
        exit 1
        ;;
    *)
        echo 'Usage: deploy.sh migrate | create-admin USERNAME | deploy' >&2
        exit 2
        ;;
esac
