package br.edu.contratofacil.bean;

import br.edu.contratofacil.dao.UsuarioDAO;
import br.edu.contratofacil.model.Usuario;
import jakarta.enterprise.context.RequestScoped;
import jakarta.faces.application.FacesMessage;
import jakarta.faces.context.FacesContext;
import jakarta.inject.Named;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpSession;

import java.sql.SQLException;

@Named
@RequestScoped
/**
 * Responsabilidade da camada de apresentação.
 * Recebe as credenciais da tela de login, consulta o UsuarioDAO e inicia a sessão.
 *  * A senha não deve permanecer guardada no bean depois da tentativa.
 */
public class LoginBean {
    private String login;
    private String senha;

    public String entrar() {
        try {
            Usuario usuario = new UsuarioDAO().autenticar(login, senha);
            senha = null;
            if (usuario == null) {
                mensagem("Usuário ou senha inválidos.");
                return null;
            }

            HttpServletRequest req = (HttpServletRequest) FacesContext.getCurrentInstance()
                    .getExternalContext().getRequest();
            HttpSession sessao = req.getSession(true);
            req.changeSessionId();
            sessao.setAttribute("usuarioLogado", usuario);
            return "/index.xhtml?faces-redirect=true";
        } catch (SQLException e) {
            senha = null;
            // SQLState identifica a categoria da falha sem registrar senha, hash ou SQL.
            String estado = e.getSQLState();
            if (estado == null || !estado.matches("[A-Z0-9]{5}")) estado = "XXXXX";
            java.util.logging.Logger.getLogger(LoginBean.class.getName())
                    .warning("Falha na autenticação: SQLState=" + estado);
            mensagem("Não foi possível acessar o banco de dados (" + estado
                    + "). Confira a inicialização do Tomcat.");
            return null;
        }
    }

    public String sair() {
        FacesContext contexto = FacesContext.getCurrentInstance();
        HttpSession sessao = (HttpSession) contexto.getExternalContext().getSession(false);
        if (sessao != null) {
            sessao.invalidate();
        }
        return "/login.xhtml?faces-redirect=true";
    }

    private void mensagem(String texto) {
        FacesContext.getCurrentInstance().addMessage(null,
                new FacesMessage(FacesMessage.SEVERITY_ERROR, texto, null));
    }

    public String getLogin() { return login; }
    public void setLogin(String login) { this.login = login; }
    public String getSenha() { return senha; }
    public void setSenha(String senha) { this.senha = senha; }
}
