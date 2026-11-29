# Git workflow

Never work on `main`. Work on your own branch, then open a pull request. The repo creator (`@farhan-sadik247`) reviews and merges it into `main`.

## 1. Clone the repo (first time only)

```bash
git clone https://github.com/farhan-sadik247/hatbazar.git
cd hatbazar
```

## 2. Get the latest `main`

```bash
git switch main
git fetch origin
git pull origin main
```

## 3. Create your branch

```bash
git switch -c g1/send-money
```

Name it `<group>/<what-you-are-doing>`: `g1/…`, `g2/…`, `g3/…`, `g4/…`, `core/…` or `docs/…`.

## 4. Work and commit on your branch

```bash
git add .
git commit -m "g1: Add send money screen"
```

## 5. Push your branch

```bash
git push -u origin g1/send-money
```

## 6. Create a pull request to `main`

1. Open <https://github.com/farhan-sadik247/hatbazar>.
2. Click **Compare & pull request**.
3. Base: **main**, compare: **your branch**.
4. Add a short title and description, then click **Create pull request**.

## 7. Review and merge

The repo creator reviews the pull request. If changes are requested, fix them on the same branch and push again (`git add .`, `git commit`, `git push`). Once approved, the repo creator merges it into `main`.

## 8. Start the next task

Go back to step 2 and create a new branch from the latest `main`.
