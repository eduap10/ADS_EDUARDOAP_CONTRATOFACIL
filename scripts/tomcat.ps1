# Inicialização/parada do Tomcat para executar o WAR do ContratoFácil.
# As credenciais de banco são passadas por ambiente e não devem ser gravadas no repositório.
[CmdletBinding()]
param([string]$TomcatHome = $env:CATALINA_HOME, [switch]$Stop, [switch]$SkipPasswordPrompt)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path $PSScriptRoot -Parent
$base = Join-Path $projectRoot '.runtime/tomcat-base'
$war = Join-Path $projectRoot 'target/contratofacil.war'
$server = Join-Path $base 'conf/server.xml'
if ($Stop) {
    # Somente o Java cuja base corresponde exatamente a este projeto.
    $pattern = '(?:^|\s)"?' + [regex]::Escape("-Dcatalina.base=$base") + '(?:"|\s|$)'
    $running = @(Get-CimInstance Win32_Process -Filter "Name='java.exe'" | Where-Object {
        $_.CommandLine -match $pattern -and $_.CommandLine.Contains('org.apache.catalina.startup.Bootstrap')
    })
    if ($running.Count -gt 1) { throw 'Mais de um Tomcat para esta base; nenhum processo foi encerrado.' }
    if ($running.Count -eq 1) { Stop-Process -Id $running[0].ProcessId }
    Write-Host 'Tomcat deste projeto parado.'
    return
}
if (!$TomcatHome) {
    $TomcatHome = Get-ChildItem (Join-Path $projectRoot '.runtime/apache-tomcat-10.1.*') -Directory |
        Sort-Object LastWriteTime -Descending | Select-Object -First 1 -ExpandProperty FullName
}
if (!$TomcatHome -or !(Test-Path (Join-Path $TomcatHome 'bin/bootstrap.jar'))) {
    throw 'Extraia o Tomcat 10.1 em .runtime ou informe -TomcatHome. Consulte o README.'
}
$TomcatHome = (Resolve-Path -LiteralPath $TomcatHome).Path
if (!(Test-Path $war)) { throw 'Execute mvn clean package primeiro.' }
foreach ($setting in @{DB_NAME='contratofacil'; DB_USER='contratofacil_app'}.GetEnumerator()) {
    $value = [Environment]::GetEnvironmentVariable($setting.Key)
    if ($value -and $value -ne $setting.Value) { throw "$($setting.Key) deve ser $($setting.Value) para este projeto." }
}
if ($env:DB_HOST -and $env:DB_HOST -notin @('localhost', '127.0.0.1')) { throw 'Use um PostgreSQL local em DB_HOST.' }
$httpPort = 8080
if (Test-Path -LiteralPath $server) {
    [xml]$serverConfig = Get-Content -LiteralPath $server -Raw
    $connector = @($serverConfig.Server.Service.Connector)
    if ($connector.Count -ne 1 -or $connector[0].address -ne '127.0.0.1') {
        throw 'A base local deve conter um unico Connector em 127.0.0.1.'
    }
    $httpPort = [int]$connector[0].port
    if ($httpPort -lt 1024 -or $httpPort -gt 65535) { throw 'Porta HTTP local invalida.' }
}
$portCheck = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $httpPort)
try { $portCheck.Start() } catch { throw "Porta $httpPort ocupada. Confira o servidor antes de executar novamente." } finally { $portCheck.Stop() }

# Configuracao exclusiva do projeto; a instalacao do Tomcat nao e alterada.
foreach ($directory in @('conf', 'logs', 'temp', 'webapps', 'work')) {
    New-Item -ItemType Directory -Force -Path (Join-Path $base $directory) | Out-Null
}
foreach ($file in @('web.xml', 'catalina.properties', 'logging.properties', 'context.xml')) {
    $destination = Join-Path $base "conf/$file"
    if (!(Test-Path $destination)) { Copy-Item -LiteralPath (Join-Path $TomcatHome "conf/$file") -Destination $destination }
}
if (!(Test-Path $server)) {
    @'
<?xml version="1.0" encoding="UTF-8"?>
<Server port="-1">
  <Service name="Catalina">
    <Connector address="127.0.0.1" port="8080" protocol="HTTP/1.1" connectionTimeout="20000" URIEncoding="UTF-8" />
    <Engine name="Catalina" defaultHost="localhost">
      <Host name="localhost" appBase="webapps" unpackWARs="true" autoDeploy="false" />
    </Engine>
  </Service>
</Server>
'@ | Set-Content -LiteralPath $server -Encoding UTF8
}

$previousPassword = $env:DB_PASSWORD
$secret = $null
try {
    if (!$SkipPasswordPrompt) {
        $secret = Read-Host 'Senha de contratofacil_app (nao sera gravada)' -AsSecureString
        $env:DB_PASSWORD = (New-Object System.Net.NetworkCredential('', $secret)).Password
        if ([string]::IsNullOrWhiteSpace($env:DB_PASSWORD)) { throw 'Informe a senha da aplicacao.' }
    }
    if ([string]::IsNullOrWhiteSpace($env:DB_PASSWORD)) { throw 'DB_PASSWORD ausente. Informe a senha do PostgreSQL antes de iniciar.' }
    Copy-Item -LiteralPath $war -Destination (Join-Path $base 'webapps/contratofacil.war') -Force
    $jdkDirectory = $env:JAVA_HOME
    if (!$jdkDirectory) {
        # Evita o lancador javapath da Oracle, que cria um processo intermediario.
        $info = New-Object Diagnostics.ProcessStartInfo
        $info.FileName = (Get-Command java).Source
        $info.Arguments = '-XshowSettings:properties -version'
        $info.UseShellExecute = $false
        $info.CreateNoWindow = $true
        $info.RedirectStandardError = $true
        $probeJava = [Diagnostics.Process]::Start($info)
        try {
            $properties = $probeJava.StandardError.ReadToEnd()
            $probeJava.WaitForExit()
            $jdkDirectory = [regex]::Match($properties, '(?m)^\s*java.home\s*=\s*(.+)$').Groups[1].Value.Trim()
        } finally { $probeJava.Dispose() }
    }
    if (!$jdkDirectory) { throw 'Configure JAVA_HOME com o diretorio do JDK 21.' }
    $java = Join-Path $jdkDirectory 'bin/java.exe'
    # Verifica a mesma conexão JDBC usada pelo login antes de abrir o servidor.
    # A senha continua apenas no ambiente do processo; não vai para argumentos.
    $exploded = Join-Path $projectRoot 'target/contratofacil/WEB-INF'
    $classes = Join-Path $exploded 'classes'
    $libs = Join-Path $exploded 'lib/*'
    if (!(Test-Path (Join-Path $classes 'br/edu/contratofacil/db/DiagnosticoConexao.class'))) {
        throw 'Compile a versao atual com mvn clean verify antes de iniciar.'
    }
    & $java '-cp' "$classes;$libs" 'br.edu.contratofacil.db.DiagnosticoConexao'
    if ($LASTEXITCODE -ne 0) { throw 'Conexao ou tabela de usuarios indisponivel. Confira o SQLState acima; nenhum dado foi alterado.' }
    Write-Host "Tomcat: http://localhost:$httpPort/contratofacil/ | Logs neste terminal. Use a tarefa parar Tomcat para encerrar."
    $javaArgs = @(
        '-Dfile.encoding=UTF-8', "-Dcatalina.home=$TomcatHome", "-Dcatalina.base=$base",
        "-Djava.io.tmpdir=$base/temp", "-Djava.util.logging.config.file=$base/conf/logging.properties",
        '-Djava.util.logging.manager=org.apache.juli.ClassLoaderLogManager',
        '-cp', "$TomcatHome/bin/bootstrap.jar;$TomcatHome/bin/tomcat-juli.jar",
        'org.apache.catalina.startup.Bootstrap', 'start'
    )
    & $java @javaArgs
    # A parada solicitada por -Stop tambem encerra esta chamada nativa.
} finally {
    $env:DB_PASSWORD = $previousPassword
    if ($secret) { $secret.Dispose() }
}
