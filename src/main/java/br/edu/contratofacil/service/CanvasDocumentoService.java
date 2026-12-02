package br.edu.contratofacil.service;

import br.edu.contratofacil.model.Colaborador;
import java.nio.charset.StandardCharsets;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.*;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.stream.ImageInputStream;
import org.jsoup.nodes.Entities;

/**
 * Documento de composição livre (A4, coordenadas relativas).
 * Protocolo textual versionado, sem JSON externo e sem HTML arbitrário.
 * Os textos ricos são sanitizados por DocumentoService antes de persistir.
 */
/**
 * Interpreta o formato CFCANVAS1 da página A4: posição, dimensão e conteúdo
 *  * de cada objeto. Valida limites e tipos antes de produzir HTML seguro.
 *  * Separar esta validação do JavaScript impede confiar apenas no navegador.
 */
public final class CanvasDocumentoService {
    public static final String CABECALHO = "CFCANVAS1\n";
    private static final int LARGURA = 642, ALTURA = 907, MAX_OBJETOS = 100;
    private static final int MAX_IMAGEM_BYTES = 270_000, MAX_DOCUMENTO = 2_000_000;
    private static final Set<String> LINHAS = Set.of("horizontal","vertical","diagonal");
    private static final Set<String> ESTILOS = Set.of("grade","listrado","simples");
    private static final Set<String> PAPEIS = Set.of("colaborador","gestor","testemunha1","testemunha2","outro");
    private CanvasDocumentoService() {}

    // Formulários HTML normalizam quebras de linha para CRLF ao submeter.
    // Também reconhece o invólucro <p>...<br>...</p> gravado por versões antigas.
    // Só aceita o invólucro exclusivo do protocolo; HTML comum não é convertido.
    private static String protocolo(String texto) {
        if (texto == null) return null;
        String limpo = texto.replace("\r\n", "\n").replace('\r', '\n');
        if (limpo.startsWith(CABECALHO)) return limpo;
        if (!limpo.startsWith("<p>") || !limpo.contains("CFCANVAS1")) return null;
        var corpo = org.jsoup.Jsoup.parseBodyFragment(limpo).body();
        if (corpo.childrenSize() != 1 || !corpo.child(0).normalName().equals("p")
                || corpo.child(0).attributesSize() != 0) return null;
        StringBuilder linhas = new StringBuilder();
        for (var no : corpo.child(0).childNodes()) {
            if (no instanceof org.jsoup.nodes.TextNode n) linhas.append(n.getWholeText());
            else if (no instanceof org.jsoup.nodes.Element el && el.normalName().equals("br")) linhas.append('\n');
            else return null;
        }
        String recuperado = linhas.toString();
        return recuperado.startsWith(CABECALHO) ? recuperado : null;
    }

    public static boolean ehCanvas(String texto) {
        return protocolo(texto) != null;
    }

    // Impede salvar uma folha que contém apenas caixas de texto vazias.
    // Imagens, linhas, tabelas e assinaturas continuam sendo componentes válidos.
    public static boolean temConteudo(String dados) {
        for (Objeto o : ler(dados)) {
            if (!o.tipo().equals("T")) return true;
            String html = decodificar(o.campos()[5], 20_000);
            if (!org.jsoup.Jsoup.parseBodyFragment(html).text().isBlank()
                    || html.contains("{{empresa.logo}}")) return true;
        }
        return false;
    }

    private record Objeto(String tipo,int x,int y,int w,int h,String[] campos) { }

    private static int numero(String s,int min,int max) {
        try {
            int n = Integer.parseInt(s);
            if(n < min || n > max) throw new IllegalArgumentException("Coordenada fora da página.");
            return n;
        } catch(NumberFormatException e) {
            throw new IllegalArgumentException("Coordenada inválida.",e);
        }
    }

    private static String decodificar(String dado,int max) {
        if (dado.length() > max * 2) throw new IllegalArgumentException("Conteúdo longo demais.");
        try {
            String valor = new String(Base64.getDecoder().decode(dado),StandardCharsets.UTF_8);
            if (valor.length() > max) throw new IllegalArgumentException("Conteúdo longo demais.");
            return valor;
        } catch (IllegalArgumentException e) {
            throw new IllegalArgumentException("Conteúdo do componente inválido.",e);
        }
    }

    private static byte[] imagemValida(String tipo,String dados) {
        if(!Set.of("image/png","image/jpeg").contains(tipo) ||
           dados == null || dados.length() > 365_000 || dados.isBlank())
            throw new IllegalArgumentException("Somente imagens PNG/JPEG compactadas são permitidas.");
        byte[] bytes;
        try { bytes=Base64.getDecoder().decode(dados); }
        catch(IllegalArgumentException e) { throw new IllegalArgumentException("Dados de imagem inválidos.",e); }
        if(bytes.length<12 || bytes.length>MAX_IMAGEM_BYTES)
            throw new IllegalArgumentException("Imagem deve ter no máximo 270 KB.");
        boolean png=bytes.length>=8 &&
            (bytes[0]&255)==137&&(bytes[1]&255)==80&&(bytes[2]&255)==78&&(bytes[3]&255)==71 &&
            (bytes[4]&255)==13&&(bytes[5]&255)==10&&(bytes[6]&255)==26&&(bytes[7]&255)==10;
        boolean jpeg=bytes.length>=4&&(bytes[0]&255)==255&&(bytes[1]&255)==216 &&
            (bytes[2]&255)==255&&(bytes[bytes.length-2]&255)==255&&(bytes[bytes.length-1]&255)==217;
        if(!("image/png".equals(tipo) && png || "image/jpeg".equals(tipo) && jpeg))
            throw new IllegalArgumentException("Assinatura de imagem PNG/JPEG inválida.");
        // Só validar a assinatura permite salvar imagens truncadas e descobrir
        // o problema apenas na emissão do PDF/Word. Decodificamos com ImageIO
        // antes de persistir e limitamos as dimensões para evitar uso excessivo de memória.
        try (ImageInputStream entrada = ImageIO.createImageInputStream(new ByteArrayInputStream(bytes))) {
            if (entrada == null) throw new IllegalArgumentException("Imagem ilegível.");
            Iterator<ImageReader> leitores = ImageIO.getImageReaders(entrada);
            if (!leitores.hasNext()) throw new IllegalArgumentException("Imagem ilegível.");
            ImageReader leitor = leitores.next();
            try {
                leitor.setInput(entrada, true, true);
                int largura = leitor.getWidth(0), altura = leitor.getHeight(0);
                if (largura < 1 || altura < 1 || largura > 4096 || altura > 4096
                        || (long) largura * altura > 16_000_000L)
                    throw new IllegalArgumentException("Dimensões da imagem inválidas.");
                if (leitor.read(0) == null)
                    throw new IllegalArgumentException("Imagem sem dados decodificáveis.");
            } finally {
                leitor.dispose();
            }
        } catch (IOException | RuntimeException e) {
            throw new IllegalArgumentException("Imagem PNG/JPEG inválida ou corrompida.", e);
        }
        return bytes;
    }

    private static String codificar(String valor) {
        return Base64.getEncoder().encodeToString(valor.getBytes(StandardCharsets.UTF_8));
    }

    private static List<Objeto> ler(String bruto) {
        bruto = protocolo(bruto);
        if (bruto == null || bruto.length() > MAX_DOCUMENTO)
            throw new IllegalArgumentException("Formato de documento inválido.");
        String[] linhas = bruto.substring(CABECALHO.length()).split("\n",-1);
        List<Objeto> resultado = new ArrayList<>();
        for(String linha:linhas) {
            if(linha.isBlank()) continue;
            if(resultado.size() >= MAX_OBJETOS) throw new IllegalArgumentException("Limite de 100 elementos.");
            String[] f = linha.split("\\|",-1);
            if(f.length < 6) throw new IllegalArgumentException("Componente incompleto.");
            int x=numero(f[1],0,LARGURA),y=numero(f[2],0,ALTURA);
            int w=numero(f[3],20,LARGURA),h=numero(f[4],10,ALTURA);
            if(x+w > LARGURA || y+h > ALTURA)
                throw new IllegalArgumentException("Elemento fora dos limites da página.");
            switch(f[0]) {
                case "T" -> {
                    if(f.length!=6) throw new IllegalArgumentException("Texto inválido.");
                    decodificar(f[5],20_000);
                }
                case "L" -> {
                    if(f.length!=8 || !LINHAS.contains(f[5]) || !f[7].matches("[0-9a-fA-F]{6}"))
                        throw new IllegalArgumentException("Linha inválida.");
                    numero(f[6],1,12);
                }
                case "S" -> {
                    if(f.length!=6 || !PAPEIS.contains(f[5]))
                        throw new IllegalArgumentException("Assinatura inválida.");
                }
                case "G" -> {
                    if(f.length!=10 || !ESTILOS.contains(f[5]) || !Set.of("0","1").contains(f[6]))
                        throw new IllegalArgumentException("Tabela inválida.");
                    int nlin=numero(f[7],1,12), ncol=numero(f[8],1,8);
                    String celulas=decodificar(f[9],25_000);
                    if(celulas.split("\u001f",-1).length!=nlin*ncol)
                        throw new IllegalArgumentException("Quantidade de células inválida.");
                }
                case "I" -> {
                    if(f.length!=7 && !(f.length==8 && "fundo".equals(f[7])))
                        throw new IllegalArgumentException("Componente de imagem inválido.");
                    imagemValida(f[5],f[6]);
                }
                default -> throw new IllegalArgumentException("Tipo de componente desconhecido.");
            }
            resultado.add(new Objeto(f[0],x,y,w,h,f));
        }
        if(resultado.isEmpty()) throw new IllegalArgumentException("Documento vazio.");
        // CFCANVAS1 continua aceitando a imagem antiga de sete campos.
        // O oitavo campo opcional marca o papel de fundo; uma ordenação
        // estável garante que nenhum conteúdo seja encoberto na emissão.
        resultado.sort(Comparator.comparingInt(o -> ehFundo(o) ? 0 : 1));
        return resultado;
    }

    private static boolean ehFundo(Objeto o) {
        return "I".equals(o.tipo()) && o.campos().length == 8;
    }

    public static String normalizar(String entrada) {
        List<Objeto> objetos=ler(entrada);
        StringBuilder seguro=new StringBuilder(CABECALHO);
        for(Objeto o:objetos) {
            String[] f=o.campos().clone();
            if(o.tipo().equals("T")) f[5]=codificar(DocumentoService.sanitizar(decodificar(f[5],20_000)));
            if(o.tipo().equals("I")) f[6]=Base64.getEncoder().encodeToString(imagemValida(f[5],f[6]));
            if(o.tipo().equals("G")) {
                String[] celulas=decodificar(f[9],25_000).split("\u001f",-1);
                for(int i=0;i<celulas.length;i++) {
                    celulas[i]=celulas[i].replace("\u001e","").replace("\n"," ").strip();
                    if(celulas[i].length()>500) throw new IllegalArgumentException("Texto da célula muito longo.");
                }
                f[9]=codificar(String.join("\u001f",celulas));
            }
            seguro.append(String.join("|",f)).append('\n');
        }
        return seguro.toString();
    }

    public static String preencher(String dados,Colaborador pessoa,Map<String,String> extras) {
        List<Objeto> objetos=ler(dados);
        StringBuilder html=new StringBuilder(1000+dados.length());
        html.append("<div class=\"cf-canvas-documento\" style=\"position:relative;width:170mm;height:240mm;\">");
        for(Objeto o:objetos) {
            String[] f=o.campos();
            String estilo="position:absolute;left:"+mm(o.x(),LARGURA,170)
                +"mm;top:"+mm(o.y(),ALTURA,240)+"mm;width:"+mm(o.w(),LARGURA,170)
                +"mm;height:"+mm(o.h(),ALTURA,240)+"mm;overflow:hidden;box-sizing:border-box;z-index:"+(ehFundo(o)?0:1)+";";
            html.append("<div class=\"cf-canvas-item cf-canvas-"+o.tipo()+(ehFundo(o)?" cf-canvas-fundo":"")+"\" style=\"")
                .append(estilo).append("\">");
            switch(o.tipo()) {
                case "T" -> {
                    String texto=decodificar(f[5],20_000);
                    html.append("<div class=\"cf-canvas-texto\">")
                        .append(DocumentoService.preencher(texto,pessoa,extras)).append("</div>");
                }
                case "L" -> {
                    String cor=f[7], grossura=f[6],direcao=f[5];
                    if("vertical".equals(direcao))
                        html.append("<div style=\"height:100%;border-left:").append(grossura)
                            .append("px solid #").append(cor).append(";\"></div>");
                    else
                        html.append("<div class=\"cf-linha-").append(direcao)
                            .append("\" style=\"height:50%;border-bottom:").append(grossura)
                            .append("px solid #").append(cor).append(";\"></div>");
                }
                case "G" -> {
                    int linhas=Integer.parseInt(f[7]),colunas=Integer.parseInt(f[8]);
                    String[] celulas=decodificar(f[9],25_000).split("\u001f",-1);
                    html.append("<table class=\"cf-tabela cf-tabela-").append(f[5])
                        .append("\" style=\"width:100%;border-collapse:collapse;table-layout:fixed;\">");
                    for(int i=0;i<linhas;i++) {
                        html.append("<tr>");
                        for(int j=0;j<colunas;j++) {
                            boolean cabecalho=i==0 && "1".equals(f[6]);
                            String nome=cabecalho?"th":"td";
                            String valor=celulas[i*colunas+j];
                            String preenchido=org.jsoup.Jsoup.parseBodyFragment(
                                DocumentoService.preencher("<p>"+Entities.escape(valor)+"</p>",pessoa,extras)).text();
                            html.append("<").append(nome)
                                .append(" style=\"padding:4px;vertical-align:top;");
                            if(!"simples".equals(f[5])) html.append("border:1px solid #64748b;");
                            if(cabecalho) html.append("background:#e2e8f0;font-weight:bold;");
                            else if("listrado".equals(f[5]) && i%2!=0) html.append("background:#f1f5f9;");
                            html.append("\">").append(Entities.escape(preenchido)).append("</").append(nome).append(">");
                        }
                        html.append("</tr>");
                    }
                    html.append("</table>");
                }
                case "I" -> {
                    // O renderizador PDF não entende object-fit. Calculamos a
                    // mesma caixa proporcional do navegador antes de gerar o HTML.
                    double cw=o.w()*170.0/LARGURA, ch=o.h()*240.0/ALTURA;
                    double iw=cw, ih=ch;
                    try {
                        var imagem=ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(f[6])));
                        double escala=Math.min(cw/imagem.getWidth(),ch/imagem.getHeight());
                        iw=imagem.getWidth()*escala; ih=imagem.getHeight()*escala;
                    } catch(IOException e) {
                        throw new IllegalArgumentException("Imagem ilegível.",e);
                    }
                    html.append("<img class=\"cf-canvas-imagem\" alt=\"Imagem do documento\" src=\"data:")
                        .append(f[5]).append(";base64,").append(f[6])
                        .append("\" style=\"position:absolute;left:").append(decimal((cw-iw)/2))
                        .append("mm;top:").append(decimal((ch-ih)/2)).append("mm;width:")
                        .append(decimal(iw)).append("mm;height:").append(decimal(ih)).append("mm;\"/>");
                }
                case "S" -> {
                    String papel=f[5];
                    String label=switch(papel) {
                        case "colaborador" -> "Colaborador";
                        case "gestor" -> "Gestor";
                        case "testemunha1" -> "Testemunha 1";
                        case "testemunha2" -> "Testemunha 2";
                        default -> "Outro participante";
                    };
                    String assinante=extras==null?"":extras.getOrDefault("assinatura."+papel,"");
                    String nome=assinante.contains(":") ? assinante.substring(assinante.indexOf(':')+1).strip() : "Não informado";
                    html.append("<div class=\"cf-canvas-assinatura\" style=\"text-align:center;padding-top:12px;\">")
                        .append("<div style=\"border-bottom:1px solid #334155;height:17px;\"></div>")
                        .append("<p style=\"font-size:11px;margin:4px 0;\">")
                        .append(Entities.escape(label+": "+nome)).append("</p></div>");
                }
                default -> { }
            }
            html.append("</div>");
        }
        html.append("</div>");
        return html.toString();
    }

    private static String decimal(double valor) { return String.format(Locale.ROOT,"%.2f",valor); }

    private static String mm(int pixels,int base,int mm) {
        return String.format(Locale.ROOT,"%.2f",((double)pixels*mm)/base);
    }
}
